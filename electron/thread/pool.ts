import type { Worker } from 'node:worker_threads';
import type { EncodedSnapshot } from './context.ts';

export function failure(code: string, message = code): Error & { code: string } {
    return Object.assign(new Error(message), { code });
}
interface Job {
    id: number;
    method: string;
    args: unknown[];
    group?: string;
    resolve(value: unknown): void;
    reject(error: unknown): void;
    timer?: ReturnType<typeof setTimeout>;
    task?: { jobId: string; group?: string; started(execution: number): void };
}
interface Slot {
    worker: Worker;
    jobs: Map<number, Job>;
    readonly job?: Job;
    dead: boolean;
    initialized: boolean;
    mayReplace: boolean;
    ready: PromiseWithResolvers<string[]>;
    idleTimer?: ReturnType<typeof setTimeout>;
}
interface SnapshotRequest {
    slot: Slot;
    execution: number;
    jobId: string;
    resolve(value: EncodedSnapshot): void;
    reject(error: unknown): void;
    timer: ReturnType<typeof setTimeout>;
}
interface Options {
    minWorkers: number;
    maxWorkers: number;
    idleMs: number;
    /** 可选硬上限，只用于测试；生产环境按 worker 数推导（见 taskLimit/plainLimit）。 */
    concurrency?: number;
    queueLimit: number;
    queueWaitMs: number;
    shutdownMs: number;
    /** true（默认）= task 也按「全忙才扩容」铺开；false = task 尽量留在已有 worker 上。 */
    spreadTasks: boolean;
    /** 单个 worker 同时承载多少个 task。缺省 1。 */
    tasksPerWorker?: number;
    /** 必须给 task 留出的 worker 数：普通函数最多占 maxWorkers - reservedForTasks 个。 */
    reservedForTasks: number;
    /** 必须给普通函数留出的 worker 数：task 最多占 maxWorkers - reservedForPlain 个。 */
    reservedForPlain: number;
}

/** One utility owns exactly one module pool. Only the work Promise releases a slot. */
export class Scheduler {
    readonly capacity: { core: number; min: number; max: number; concurrency: number };
    private slots: Slot[] = [];
    private queue: Job[] = [];
    private sequence = 0;
    private controlSequence = 0;
    private snapshots = new Map<number, SnapshotRequest>();
    /** 模块 → 上次跑该模块 task 的 slot。task 默认尽量留在这里，避免为 I/O 型任务白开线程。 */
    private affinity = new Map<string, Slot>();
    private cursor = 0;
    private stopping = false;
    private stopped?: Promise<void>;
    private finish?: () => void;
    private options: Options;

    constructor(
        private factory: () => Worker,
        private event: (message: any, reply?: (message: unknown) => void) => void,
        options: Partial<Options> = {},
    ) {
        this.options = {
            minWorkers: 1,
            maxWorkers: 10,
            idleMs: 60_000,
            queueLimit: 50,
            queueWaitMs: 30_000,
            shutdownMs: 10_000,
            spreadTasks: true,
            reservedForTasks: 0,
            reservedForPlain: 0,
            ...options,
        };
        this.options.minWorkers = Math.min(Math.max(0, this.options.minWorkers), this.options.maxWorkers);
        this.capacity = { core: 1, min: this.options.minWorkers, max: this.options.maxWorkers, concurrency: this.taskLimit() };
    }
    stats() {
        return { workers: this.slots.length, active: this.activeCount(), queued: this.queue.length };
    }
    async initialize(): Promise<string[]> {
        if (this.stopping) throw failure('SHUTDOWN');
        // 常驻线程：一次起够 minWorkers（可以是 0 —— 用到才起 worker）。
        while (this.slots.length < this.options.minWorkers) this.spawn();
        for (const slot of this.slots) slot.mayReplace = true;
        return this.slots[0]?.ready.promise ?? Promise.resolve([]);
    }
    /** Recovery is control of the running instance, never another queued business call. */
    async snapshot(jobId: string): Promise<EncodedSnapshot> {
        if (this.stopping) throw failure('SHUTDOWN');
        let slot: Slot | undefined;
        let execution = 0;
        for (const candidate of this.slots) {
            if (candidate.dead) continue;
            for (const job of candidate.jobs.values()) {
                if (job.task?.jobId !== jobId) continue;
                slot = candidate;
                execution = job.id;
                break;
            }
            if (slot) break;
        }
        if (!slot) throw failure('JOB_SNAPSHOT_UNAVAILABLE');
        const controlId = ++this.controlSequence;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.snapshots.delete(controlId);
                reject(failure('JOB_RECOVERY_TIMEOUT'));
            }, 10_000);
            this.snapshots.set(controlId, { slot, execution, jobId, resolve, reject, timer });
            try {
                slot.worker.postMessage({ kind: 'snapshot', id: execution, jobId, controlId });
            } catch (error) {
                clearTimeout(timer);
                this.snapshots.delete(controlId);
                reject(error);
            }
        });
    }
    cancel(jobId: string): void {
        const index = this.queue.findIndex((job) => job.task?.jobId === jobId);
        if (index >= 0) {
            const [job] = this.queue.splice(index, 1);
            clearTimeout(job.timer);
            job.reject(failure('ABORT_ERR'));
            return;
        }
        for (const slot of this.slots) {
            for (const job of slot.jobs.values()) {
                if (job.task?.jobId !== jobId) continue;
                slot.worker.postMessage({ kind: 'abort', id: job.id, jobId });
                return;
            }
        }
    }
    submit(method: string, args: unknown[], task?: Job['task'], group?: string): Promise<unknown> {
        if (this.stopping) throw failure('SHUTDOWN');
        // 两类各自计数：task 达到容量上限不应该挡住普通函数，反之亦然。
        const taskJob = Boolean(task);
        const saturated = taskJob ? this.activeJobs(true) >= this.taskLimit() : this.activeJobs(false) >= this.plainLimit();
        if (this.queue.length >= this.options.queueLimit && saturated) throw failure('QUEUE_FULL');
        const { promise, resolve, reject } = Promise.withResolvers<unknown>();
        const job: Job = { id: ++this.sequence, method, args, resolve, reject, task, group: group ?? task?.group };
        // 队列里已有任务时也要先试一次：队头可能被上限卡住，但新任务也许正好能拿到名额。
        if (this.dispatch(job)) return promise;
        this.queue.push(job);
        job.timer = setTimeout(() => {
            const index = this.queue.indexOf(job);
            if (index < 0) return;
            this.queue.splice(index, 1);
            reject(failure('QUEUE_TIMEOUT'));
        }, this.options.queueWaitMs);
        return promise;
    }
    async call(method: string, args: unknown[], group?: string): Promise<unknown> {
        return this.submit(method, args, undefined, group);
    }

    /** 该 slot 正在跑 task。 */
    private hasTask(slot: Slot): boolean {
        for (const job of slot.jobs.values()) if (job.task) return true;
        return false;
    }
    /** 该 slot 正在跑普通函数（普通函数独占一个 worker）。 */
    private hasPlain(slot: Slot): boolean {
        return slot.jobs.size > 0 && !this.hasTask(slot);
    }
    /** 统计某一类正在跑的 job 数（task 可多个/worker，普通函数每 worker 最多 1 个）。 */
    private activeJobs(taskJob: boolean): number {
        let count = 0;
        for (const slot of this.slots) {
            if (slot.dead) continue;
            for (const job of slot.jobs.values()) if (Boolean(job.task) === taskJob) count++;
        }
        return count;
    }
    private countMode(taskJob: boolean): number {
        let count = 0;
        for (const slot of this.slots) {
            if (slot.dead) continue;
            if (this.hasTask(slot) === taskJob && slot.jobs.size > 0) count++;
        }
        return count;
    }
    /** 每个 worker 同时承载多少个 task。显式声明优先；只给了 concurrency 时按它均摊。 */
    private perWorker(): number {
        if (this.options.tasksPerWorker) return Math.max(1, this.options.tasksPerWorker);
        if (this.options.concurrency) return Math.max(1, Math.ceil(this.options.concurrency / Math.max(1, this.options.minWorkers)));
        return 1;
    }
    /**
     * task 的在飞上限完全由容量决定：task 可用 worker 数 × 每 worker 的 task 数。
     * 12 个 worker、留给普通函数 2 个 → 10 × 8 = 80。没有额外的「并发数」概念。
     */
    private taskLimit(): number {
        return this.options.concurrency ?? Math.max(1, this.modeLimit(true) * this.perWorker());
    }
    /** 普通函数一个 worker 只能跑一个。 */
    private plainLimit(): number {
        return this.modeLimit(false);
    }
    /** 这一类最多能用几个 worker：给另一类留出保底名额。 */
    private modeLimit(taskJob: boolean): number {
        const reserved = taskJob ? this.options.reservedForPlain : this.options.reservedForTasks;
        return Math.max(1, this.options.maxWorkers - Math.max(0, reserved));
    }
    private dispatch(job: Job): boolean {
        const taskJob = Boolean(job.task);
        // 两类各自计数：task 的上限是「worker 数 × 每 worker task 数」，普通函数的上限是「留给它的 worker 数」。
        // 一个 worker 只有两种状态：跑普通函数（独占 1 个），或跑 task（可多个）。
        // 两者互不插入：普通函数可能长时间占住事件循环，插进来会把同线程的 task 一起卡死。
        if (taskJob ? this.activeJobs(true) >= this.taskLimit() : this.activeJobs(false) >= this.plainLimit()) return false;
        const perWorker = this.perWorker();
        let slot: Slot | undefined;
        if (taskJob) {
            // 优先复用已有线程：同模块上次用的 worker → 已有 task 且未到阈值的 worker → 空闲 worker。
            const sticky = this.options.spreadTasks ? undefined : this.affinity.get(job.group ?? '');
            if (sticky && !sticky.dead && !this.hasPlain(sticky) && sticky.jobs.size < perWorker) slot = sticky;
            if (!slot) {
                for (const candidate of this.slots) {
                    if (candidate.dead || this.hasPlain(candidate) || !this.hasTask(candidate)) continue;
                    if (candidate.jobs.size >= perWorker) continue;
                    if (!slot || candidate.jobs.size > slot.jobs.size) slot = candidate;
                }
            }
            if (!slot) {
                for (const candidate of this.slots) {
                    if (!candidate.dead && candidate.jobs.size === 0) {
                        slot = candidate;
                        break;
                    }
                }
            }
            // 都占满了：只要还没吃掉留给普通函数的保底名额，就自己开一个。
            const canSpawn = this.slots.length < this.capacity.max && this.countMode(true) < this.modeLimit(true);
            if (!slot && canSpawn) {
                try {
                    slot = this.spawn();
                } catch (error) {
                    clearTimeout(job.timer);
                    job.reject(failure('WORKER_START', String(error)));
                    return true;
                }
            }
        } else {
            // 普通函数先用空闲 worker（包括常驻的那些），没有就扩容到「留给它的上限」。
            for (let i = 0; i < this.slots.length; i++) {
                const candidate = this.slots[(this.cursor + i) % this.slots.length];
                if (!candidate.dead && candidate.jobs.size === 0) {
                    slot = candidate;
                    break;
                }
            }
            const canSpawn = this.slots.length < this.capacity.max && this.countMode(false) < this.modeLimit(false);
            if (!slot && canSpawn) {
                try {
                    slot = this.spawn();
                } catch (error) {
                    clearTimeout(job.timer);
                    job.reject(failure('WORKER_START', String(error)));
                    return true;
                }
            }
        }
        if (!slot) return false;
        if (taskJob && job.group) this.affinity.set(job.group, slot);
        clearTimeout(job.timer);
        clearTimeout(slot.idleTimer);
        slot.jobs.set(job.id, job);
        slot.mayReplace = true;
        this.cursor = (this.slots.indexOf(slot) + 1) % this.slots.length;
        try {
            job.task?.started(job.id);
            slot.worker.postMessage({
                kind: 'call',
                id: job.id,
                method: job.method,
                args: job.args,
                jobId: job.task?.jobId,
                group: job.group,
            });
            job.args = []; // postMessage cloned them; no retry means no need to retain the input while busy.
        } catch (error) {
            this.settle(slot, job.id, undefined, failure('CLONE_ERROR', String(error)));
        }
        return true;
    }
    private spawn(mayReplace = true): Slot {
        const worker = this.factory();
        const ready = Promise.withResolvers<string[]>();
        void ready.promise.catch(() => {});
        const slot: Slot = {
            worker,
            jobs: new Map(),
            dead: false,
            initialized: false,
            mayReplace,
            ready,
            get job() {
                return this.jobs.values().next().value;
            },
        };
        this.slots.push(slot);
        worker.on('message', (message) => {
            if (slot.dead) return;
            if (message?.kind === 'ready') {
                slot.initialized = true;
                ready.resolve(message.tasks ?? []);
                return;
            }
            if (message?.kind === 'snapshot-result') {
                const request = this.snapshots.get(message.controlId);
                if (
                    !request ||
                    request.slot !== slot ||
                    request.execution !== message.id ||
                    !slot.jobs.has(message.id) ||
                    request.jobId !== message.jobId
                )
                    return;
                clearTimeout(request.timer);
                this.snapshots.delete(message.controlId);
                if (message.error) request.reject(failure(message.error.code, message.error.message));
                else request.resolve(message.snapshot);
                return;
            }
            if (message?.kind === 'event' || message?.kind === 'task-event') {
                const job = slot.jobs.get(message.id);
                if (message.kind !== 'event' && (!job || message.jobId !== job.task?.jobId)) {
                    worker.postMessage({ kind: 'emit-ack', sequence: message.sequence, error: 'JOB_EXPIRED' });
                    return;
                }
                this.event(message, (response) => {
                    if (!slot.dead) worker.postMessage(response);
                });
                return;
            }
            if (message?.kind !== 'result' || !slot.jobs.has(message.id)) return;
            this.settle(slot, message.id, message.value, message.error ? failure(message.error.code, message.error.message) : undefined);
        });
        const died = (reason: unknown) => {
            if (slot.dead) return;
            slot.dead = true;
            clearTimeout(slot.idleTimer);
            ready.reject(failure('WORKER_EXIT'));
            this.slots.splice(this.slots.indexOf(slot), 1);
            this.cursor %= Math.max(1, this.slots.length);
            for (const [group, owner] of [...this.affinity]) if (owner === slot) this.affinity.delete(group);
            for (const id of [...slot.jobs.keys()]) this.settle(slot, id, undefined, failure('WORKER_EXIT', String(reason)));
            void worker.terminate();
            if (!this.stopping && slot.initialized && slot.mayReplace && !this.slots.length) {
                try {
                    this.spawn(false);
                } catch {
                    /* next demand retries */
                }
            }
        };
        worker.on('error', died);
        worker.on('exit', (code) => died(`worker exited (${code})`));
        return slot;
    }
    /** 队列里能跑的先跑，跑不了的留在原位；队头被卡住不能连累后面的任务。 */
    private drain(): void {
        for (let index = 0; index < this.queue.length;) {
            const next = this.queue[index];
            // Remove before dispatch: postMessage clone failures may settle synchronously.
            if (this.dispatch(next)) this.queue.splice(index, 1);
            else index++;
        }
    }
    private activeCount(): number {
        let active = 0;
        for (const slot of this.slots) active += slot.jobs.size;
        return active;
    }
    private settle(slot: Slot, jobId: number, value?: unknown, error?: unknown): void {
        const job = slot.jobs.get(jobId);
        for (const [id, request] of this.snapshots)
            if (request.slot === slot && request.jobId === job?.task?.jobId) {
                clearTimeout(request.timer);
                this.snapshots.delete(id);
                request.reject(error ?? failure('JOB_TERMINAL'));
            }
        slot.jobs.delete(jobId);
        if (job) {
            if (error) job.reject(error);
            else job.resolve(value);
        }
        if (this.stopping) {
            if (!this.slots.some((slot) => slot.jobs.size)) this.finish?.();
            return;
        }
        this.drain();
        if (slot.dead || slot.jobs.size) return;
        clearTimeout(slot.idleTimer);
        slot.idleTimer = setTimeout(() => {
            if (slot.dead || slot.jobs.size || this.slots.length <= this.options.minWorkers) return;
            slot.dead = true;
            this.slots.splice(this.slots.indexOf(slot), 1);
            this.cursor %= Math.max(1, this.slots.length);
            for (const [group, owner] of [...this.affinity]) if (owner === slot) this.affinity.delete(group);
            void slot.worker.terminate();
        }, this.options.idleMs);
        slot.idleTimer.unref?.();
    }
    shutdown(): Promise<void> {
        if (this.stopped) return this.stopped;
        this.stopping = true;
        for (const job of this.queue.splice(0)) {
            clearTimeout(job.timer);
            job.reject(failure('SHUTDOWN'));
        }
        for (const slot of this.slots) {
            slot.ready.reject(failure('SHUTDOWN'));
            for (const job of slot.jobs.values()) if (job.task) this.cancel(job.task.jobId);
        }
        this.stopped = (async () => {
            const deadline = Promise.withResolvers<void>();
            const timer = setTimeout(deadline.resolve, this.options.shutdownMs);
            try {
                if (this.slots.some((slot) => slot.jobs.size)) {
                    const drained = Promise.withResolvers<void>();
                    this.finish = drained.resolve;
                    await Promise.race([drained.promise, deadline.promise]);
                }
                const exits = this.slots.map((slot) => {
                    slot.dead = true;
                    clearTimeout(slot.idleTimer);
                    for (const id of [...slot.jobs.keys()]) this.settle(slot, id, undefined, failure('SHUTDOWN'));
                    return slot.worker.terminate();
                });
                this.slots = [];
                // Native terminate resolves on exit. Drain + termination share one deadline.
                await Promise.race([Promise.allSettled(exits), deadline.promise]);
            } finally {
                clearTimeout(timer);
                this.finish = undefined;
            }
        })();
        return this.stopped;
    }
}
