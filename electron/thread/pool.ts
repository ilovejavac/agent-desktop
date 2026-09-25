import { availableParallelism } from 'node:os';
import type { Worker } from 'node:worker_threads';
import { JobRegistry } from './job-registry.ts';

export const RAW_CORE = 10;
export const RAW_MAX = 20;
export function failure(code: string, message = code): Error & { code: string } {
    return Object.assign(new Error(message), { code });
}
interface Job {
    id: number; method: string; args: unknown[];
    resolve(value: unknown): void; reject(error: unknown): void;
    timer?: ReturnType<typeof setTimeout>;
}
interface Slot { worker: Worker; job?: Job; dead: boolean }
interface Pool { slots: Slot[]; queue: Job[]; cursor: number; jobs: JobRegistry<Slot> }
interface Options { cpuBudget: number; queueLimit: number; queueWaitMs: number; shutdownMs: number }

/** Modules never borrow one another's workers. Global permits bound returned-handler concurrency.
 * Detached business work is deliberately not tracked and cannot be CPU-limited by this scheduler.
 */
export class Scheduler {
    readonly capacity: { budget: number; core: number; max: number };
    private pools = new Map<string, Pool>();
    private sequence = 0;
    private active = 0;
    private cursor = 0;
    private stopping = false;
    private stopped?: Promise<void>;
    private finish?: () => void;
    private options: Options;

    constructor(groups: readonly string[], private factory: (group: string) => Worker,
        private event: (message: { channel: string; payload: unknown }) => void, options: Partial<Options> = {}) {
        this.options = { cpuBudget: Math.max(1, availableParallelism() - 1), queueLimit: 100,
            queueWaitMs: 30_000, shutdownMs: 10_000, ...options };
        const budget = Math.max(1, Math.floor(this.options.cpuBudget));
        const share = Math.max(1, Math.floor(budget / Math.max(1, groups.length)));
        this.capacity = { budget, core: Math.min(RAW_CORE, share), max: Math.min(RAW_MAX, share) };
        for (const group of groups) this.pools.set(group, { slots: [], queue: [], cursor: 0, jobs: new JobRegistry<Slot>() });
    }

    call(group: string, method: string, args: unknown[]): Promise<unknown> {
        if (this.stopping) return Promise.reject(failure('SHUTDOWN'));
        const pool = this.pools.get(group);
        if (!pool) return Promise.reject(failure('UNKNOWN_GROUP'));
        return new Promise((resolve, reject) => {
            const job: Job = { id: ++this.sequence, method, args, resolve, reject };
            if (!pool.queue.length && this.dispatch(group, pool, job)) return;
            if (pool.queue.length >= this.options.queueLimit) { reject(failure('QUEUE_FULL')); return; }
            pool.queue.push(job);
            job.timer = setTimeout(() => {
                const index = pool.queue.indexOf(job);
                if (index < 0) return;
                pool.queue.splice(index, 1);
                reject(failure('QUEUE_TIMEOUT'));
            }, this.options.queueWaitMs);
        });
    }

    private dispatch(group: string, pool: Pool, job: Job): boolean {
        if (this.active >= this.capacity.budget) return false;
        let slot: Slot | undefined;
        for (let i = 0; i < pool.slots.length; i++) {
            const candidate = pool.slots[(pool.cursor + i) % pool.slots.length];
            if (!candidate.dead && !candidate.job) { slot = candidate; break; }
        }
        if (!slot && pool.slots.length < this.capacity.max) {
            try { slot = this.spawn(group, pool); }
            catch (error) { job.reject(failure('WORKER_START', String(error))); return true; }
        }
        if (!slot) return false;
        clearTimeout(job.timer);
        slot.job = job;
        this.active++;
        pool.cursor = (pool.slots.indexOf(slot) + 1) % pool.slots.length;
        try { slot.worker.postMessage({ kind: 'call', id: job.id, method: job.method, args: job.args }); }
        catch (error) { this.settle(slot, undefined, failure('CLONE_ERROR', String(error))); }
        return true;
    }

    private spawn(group: string, pool: Pool): Slot {
        const slot: Slot = { worker: this.factory(group), dead: false };
        pool.slots.push(slot);
        slot.worker.on('message', message => {
            if (slot.dead) return;
            if (message?.kind === 'job-control') {
                let reply: { value?: unknown; error?: { code: string; message: string } };
                try {
                    if (this.stopping && message.operation === 'register') throw failure('SHUTDOWN');
                    reply = { value: pool.jobs.execute(slot, message.operation, message.jobId, message.token) };
                } catch (error) {
                    reply = { error: { code: error instanceof Error && 'code' in error ? String(error.code) : 'JOB_CONTROL_ERROR', message: String(error) } };
                }
                slot.worker.postMessage({ kind: 'job-control-result', requestId: message.requestId, ...reply });
                return;
            }
            if (message?.kind === 'event') { this.event(message); return; }
            if (message?.kind !== 'result' || message.id !== slot.job?.id) return;
            this.settle(slot, message.value, message.error ? failure(message.error.code, message.error.message) : undefined);
        });
        const died = (reason: unknown) => {
            if (slot.dead) return;
            slot.dead = true;
            pool.jobs.removeOwner(slot);
            pool.slots.splice(pool.slots.indexOf(slot), 1);
            pool.cursor %= Math.max(1, pool.slots.length);
            this.settle(slot, undefined, failure('WORKER_EXIT', String(reason)));
            void slot.worker.terminate();
        };
        slot.worker.on('error', died);
        slot.worker.on('exit', code => died(`worker exited (${code})`));
        return slot;
    }

    private settle(slot: Slot, value?: unknown, error?: unknown): void {
        const job = slot.job;
        if (job) {
            slot.job = undefined;
            this.active--;
            if (error) job.reject(error); else job.resolve(value);
        }
        if (this.stopping) { if (!this.active) this.finish?.(); }
        else this.drain();
    }

    private drain(): void {
        const entries = [...this.pools];
        for (let count = 0; count < entries.length; count++) {
            const index = this.cursor++ % entries.length;
            const [group, pool] = entries[index];
            const job = pool.queue[0];
            // Remove before dispatch: postMessage clone failures may settle synchronously.
            if (job) {
                pool.queue.shift();
                if (!this.dispatch(group, pool, job)) pool.queue.unshift(job);
            }
        }
    }

    shutdown(): Promise<void> {
        if (this.stopped) return this.stopped;
        this.stopping = true;
        for (const pool of this.pools.values()) for (const job of pool.queue.splice(0)) {
            clearTimeout(job.timer); job.reject(failure('SHUTDOWN'));
        }
        this.stopped = (async () => {
            let timer: ReturnType<typeof setTimeout> | undefined;
            if (this.active) await new Promise<void>(resolve => {
                this.finish = resolve;
                timer = setTimeout(resolve, this.options.shutdownMs);
            });
            clearTimeout(timer);
            for (const pool of this.pools.values()) for (const slot of [...pool.slots]) {
                slot.dead = true;
                pool.jobs.removeOwner(slot);
                this.settle(slot, undefined, failure('SHUTDOWN'));
                // Do not await termination: shutdown has an absolute upper bound.
                void slot.worker.terminate();
            }
        })();
        return this.stopped;
    }
}
