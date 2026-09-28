import type { Worker } from 'node:worker_threads';
import type { EncodedSnapshot } from './context.ts';

export function failure(code: string, message = code): Error & { code: string } {
    return Object.assign(new Error(message), { code });
}
interface Job {
    id: number; method: string; args: unknown[];
    resolve(value: unknown): void; reject(error: unknown): void;
    timer?: ReturnType<typeof setTimeout>;
    task?: { jobId: string; started(execution: number): void };
}
interface Slot { worker: Worker; job?: Job; dead: boolean; initialized: boolean; mayReplace: boolean; ready: PromiseWithResolvers<string[]>; idleTimer?: ReturnType<typeof setTimeout> }
interface SnapshotRequest {
    slot: Slot; execution: number; jobId: string;
    resolve(value: EncodedSnapshot): void; reject(error: unknown): void;
    timer: ReturnType<typeof setTimeout>;
}
interface Options { maxWorkers: number; idleMs: number; queueLimit: number; queueWaitMs: number; shutdownMs: number }

/** One utility owns exactly one module pool. Only the work Promise releases a slot. */
export class Scheduler {
    readonly capacity: { core: number; max: number };
    private slots: Slot[] = [];
    private queue: Job[] = [];
    private sequence = 0;
    private controlSequence = 0;
    private snapshots = new Map<number, SnapshotRequest>();
    private cursor = 0;
    private stopping = false;
    private stopped?: Promise<void>;
    private finish?: () => void;
    private options: Options;

    constructor(private factory: () => Worker,
        private event: (message: any, reply?: (message: unknown) => void) => void, options: Partial<Options> = {}) {
        this.options = { maxWorkers: 10, idleMs: 60_000, queueLimit: 50,
            queueWaitMs: 30_000, shutdownMs: 10_000, ...options };
        this.capacity = { core: 1, max: this.options.maxWorkers };
    }
    stats() { return { workers: this.slots.length, active: this.slots.filter(slot => slot.job).length, queued: this.queue.length }; }
    async initialize(): Promise<string[]> {
        if (this.stopping) throw failure('SHUTDOWN');
        const slot = this.slots[0] ?? this.spawn();
        slot.mayReplace = true;
        return slot.ready.promise;
    }
    /** Recovery is control of the running instance, never another queued business call. */
    async snapshot(jobId: string): Promise<EncodedSnapshot> {
        if (this.stopping) throw failure('SHUTDOWN');
        const slot = this.slots.find(slot => slot.job?.task?.jobId === jobId && !slot.dead);
        if (!slot?.job) throw failure('JOB_SNAPSHOT_UNAVAILABLE');
        const execution = slot.job.id;
        const controlId = ++this.controlSequence;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.snapshots.delete(controlId);
                reject(failure('JOB_RECOVERY_TIMEOUT'));
            }, 10_000);
            this.snapshots.set(controlId, { slot, execution, jobId, resolve, reject, timer });
            try { slot.worker.postMessage({ kind: 'snapshot', id: execution, jobId, controlId }); }
            catch (error) { clearTimeout(timer); this.snapshots.delete(controlId); reject(error); }
        });
    }
    cancel(jobId: string): void {
        const index = this.queue.findIndex(job => job.task?.jobId === jobId);
        if (index >= 0) {
            const [job] = this.queue.splice(index, 1);
            clearTimeout(job.timer); job.reject(failure('ABORT_ERR')); return;
        }
        const slot = this.slots.find(slot => slot.job?.task?.jobId === jobId);
        slot?.worker.postMessage({ kind: 'abort', id: slot.job!.id, jobId });
    }
    submit(method: string, args: unknown[], task?: Job['task']): Promise<unknown> {
        if (this.stopping) throw failure('SHUTDOWN');
        if (this.queue.length >= this.options.queueLimit && this.slots.length >= this.capacity.max && this.slots.every(slot => slot.job)) throw failure('QUEUE_FULL');
        const { promise, resolve, reject } = Promise.withResolvers<unknown>();
        const job: Job = { id: ++this.sequence, method, args, resolve, reject, task };
        if (!this.queue.length && this.dispatch(job)) return promise;
        this.queue.push(job);
        job.timer = setTimeout(() => {
            const index = this.queue.indexOf(job);
            if (index < 0) return;
            this.queue.splice(index, 1);
            reject(failure('QUEUE_TIMEOUT'));
        }, this.options.queueWaitMs);
        return promise;
    }
    async call(method: string, args: unknown[]): Promise<unknown> { return this.submit(method, args); }

    private dispatch(job: Job): boolean {
        let slot: Slot | undefined;
        for (let i = 0; i < this.slots.length; i++) {
            const candidate = this.slots[(this.cursor + i) % this.slots.length];
            if (!candidate.dead && !candidate.job) { slot = candidate; break; }
        }
        if (!slot && this.slots.length < this.capacity.max) {
            try { slot = this.spawn(); }
            catch (error) { clearTimeout(job.timer); job.reject(failure('WORKER_START', String(error))); return true; }
        }
        if (!slot) return false;
        clearTimeout(job.timer); clearTimeout(slot.idleTimer);
        slot.job = job;
        slot.mayReplace = true;
        this.cursor = (this.slots.indexOf(slot) + 1) % this.slots.length;
        try {
            job.task?.started(job.id);
            slot.worker.postMessage({ kind: 'call', id: job.id, method: job.method, args: job.args, jobId: job.task?.jobId });
            job.args = []; // postMessage cloned them; no retry means no need to retain the input while busy.
        } catch (error) { this.settle(slot, undefined, failure('CLONE_ERROR', String(error))); }
        return true;
    }
    private spawn(mayReplace = true): Slot {
        const worker = this.factory();
        const ready = Promise.withResolvers<string[]>();
        void ready.promise.catch(() => {});
        const slot: Slot = { worker, dead: false, initialized: false, mayReplace, ready };
        this.slots.push(slot);
        worker.on('message', message => {
            if (slot.dead) return;
            if (message?.kind === 'ready') { slot.initialized = true; ready.resolve(message.tasks ?? []); return; }
            if (message?.kind === 'snapshot-result') {
                const request = this.snapshots.get(message.controlId);
                if (!request || request.slot !== slot || request.execution !== message.id ||
                    request.execution !== slot.job?.id || request.jobId !== message.jobId) return;
                clearTimeout(request.timer); this.snapshots.delete(message.controlId);
                if (message.error) request.reject(failure(message.error.code, message.error.message));
                else request.resolve(message.snapshot);
                return;
            }
            if (message?.kind === 'event' || message?.kind === 'task-event') {
                if (message.kind !== 'event' && (message.id !== slot.job?.id || message.jobId !== slot.job?.task?.jobId)) {
                    worker.postMessage({ kind: 'emit-ack', sequence: message.sequence, error: 'JOB_EXPIRED' });
                    return;
                }
                this.event(message, response => { if (!slot.dead) worker.postMessage(response); }); return;
            }
            if (message?.kind !== 'result' || message.id !== slot.job?.id) return;
            this.settle(slot, message.value, message.error ? failure(message.error.code, message.error.message) : undefined);
        });
        const died = (reason: unknown) => {
            if (slot.dead) return;
            slot.dead = true;
            clearTimeout(slot.idleTimer);
            ready.reject(failure('WORKER_EXIT'));
            this.slots.splice(this.slots.indexOf(slot), 1);
            this.cursor %= Math.max(1, this.slots.length);
            this.settle(slot, undefined, failure('WORKER_EXIT', String(reason)));
            void worker.terminate();
            if (!this.stopping && slot.initialized && slot.mayReplace && !this.slots.length) {
                try { this.spawn(false); } catch { /* next demand retries */ }
            }
        };
        worker.on('error', died);
        worker.on('exit', code => died(`worker exited (${code})`));
        return slot;
    }
    private settle(slot: Slot, value?: unknown, error?: unknown): void {
        const job = slot.job;
        for (const [id, request] of this.snapshots) if (request.slot === slot) {
            clearTimeout(request.timer); this.snapshots.delete(id);
            request.reject(error ?? failure('JOB_TERMINAL'));
        }
        slot.job = undefined;
        if (job) { if (error) job.reject(error); else job.resolve(value); }
        if (this.stopping) { if (!this.slots.some(slot => slot.job)) this.finish?.(); return; }
        while (this.queue.length) {
            // Remove before dispatch: postMessage clone failures may settle synchronously.
            const next = this.queue.shift()!;
            if (!this.dispatch(next)) { this.queue.unshift(next); break; }
        }
        if (slot.dead || slot.job) return;
        clearTimeout(slot.idleTimer);
        slot.idleTimer = setTimeout(() => {
            if (slot.dead || slot.job || this.slots.length <= 1) return;
            slot.dead = true;
            this.slots.splice(this.slots.indexOf(slot), 1);
            this.cursor %= Math.max(1, this.slots.length);
            void slot.worker.terminate();
        }, this.options.idleMs);
        slot.idleTimer.unref?.();
    }
    shutdown(): Promise<void> {
        if (this.stopped) return this.stopped;
        this.stopping = true;
        for (const job of this.queue.splice(0)) { clearTimeout(job.timer); job.reject(failure('SHUTDOWN')); }
        for (const slot of this.slots) {
            slot.ready.reject(failure('SHUTDOWN'));
            if (slot.job?.task) this.cancel(slot.job.task.jobId);
        }
        this.stopped = (async () => {
            const deadline = Promise.withResolvers<void>();
            const timer = setTimeout(deadline.resolve, this.options.shutdownMs);
            try {
                if (this.slots.some(slot => slot.job)) {
                    const drained = Promise.withResolvers<void>();
                    this.finish = drained.resolve;
                    await Promise.race([drained.promise, deadline.promise]);
                }
                const exits = this.slots.map(slot => {
                    slot.dead = true;
                    clearTimeout(slot.idleTimer);
                    this.settle(slot, undefined, failure('SHUTDOWN'));
                    return slot.worker.terminate();
                });
                this.slots = [];
                // Native terminate resolves on exit. Drain + termination share one deadline.
                await Promise.race([Promise.allSettled(exits), deadline.promise]);
            } finally { clearTimeout(timer); this.finish = undefined; }
        })();
        return this.stopped;
    }
}
