const taskMarker = Symbol.for('wali.task');
const snapshotWork = Symbol.for('wali.task.snapshotWork');
declare const snapshotType: unique symbol;
declare const captureType: unique symbol;
/** Produced by capture(), not an arbitrary payload with a guessed watermark. */
export interface SnapshotCapture<S> {
    readonly [captureType]: S;
}
export interface SnapshotSource<S> {
    provide(read: () => SnapshotCapture<S> | Promise<SnapshotCapture<S>>): void;
    /** Capture the value and current emission boundary synchronously, before any await. */
    capture(value: S): SnapshotCapture<S>;
}
export type Task<A extends unknown[] = any[], R = unknown, S = unknown> = ((signal: AbortSignal, ...args: A) => R) & {
    readonly [taskMarker]: true;
    readonly [snapshotType]?: S;
};

/** The returned/awaited promise is the entire execution lifetime. */
export function task<A extends unknown[], R>(work: (signal: AbortSignal, ...args: A) => R): Task<A, R> {
    return Object.assign((signal: AbortSignal, ...args: A): R => work(signal, ...args), { [taskMarker]: true as const });
}
/** Per-execution business state stays in the work closure, including its snapshot reader. */
task.withSnapshot =
    <S>() =>
    <A extends unknown[], R>(work: (signal: AbortSignal, snapshot: SnapshotSource<S>, ...args: A) => R): Task<A, R, S> =>
        Object.assign(
            task((_signal: AbortSignal, ..._args: A): R => {
                throw new Error('SNAPSHOT_CONTEXT_REQUIRED');
            }),
            { [snapshotWork]: work },
        ) as Task<A, R, S>;

export function getSnapshotWork(
    value: Task,
): ((signal: AbortSignal, snapshot: SnapshotSource<unknown>, ...args: any[]) => unknown) | undefined {
    return (value as unknown as Record<symbol, any>)[snapshotWork];
}
export function isTask(value: unknown): value is Task {
    return typeof value === 'function' && (value as Task)[taskMarker] === true;
}

export type JobState = 'queued' | 'running' | 'cancelling' | 'succeeded' | 'failed' | 'cancelled';
/** A cursor is meaningful only alongside the local state built through this event. */
export interface TaskCursor {
    readonly jobId: string;
    readonly generation: string;
    readonly sequence: number;
}
export const TASK_EVENT_BYTES = 256 * 1024;
export const TASK_REPLAY_COUNT = 64;
/** 每个任务的重放窗口总字节上限：小事件仍保留 64 条，大事件按字节淘汰到 8 MiB 以内。 */
export const TASK_REPLAY_BYTES = 8 * 1024 * 1024;
declare const jobType: unique symbol;
export type JobId<R = unknown, E = Record<string, unknown>, S = unknown> = string & {
    readonly [jobType]: { result: R; events: E; snapshot: S };
};
export type JobEvents<E> = { [K in keyof E]: (listener: (payload: E[K]) => void) => () => void };
export type JobConnectionState = 'connected' | 'reconnecting' | 'recovering' | 'failed';
export interface RemoteJob<R = unknown, E = Record<string, unknown>, S = unknown> {
    readonly id: JobId<R, E, S>;
    readonly state: JobState;
    readonly connection: JobConnectionState;
    readonly recoveryError: Error | undefined;
    readonly cursor: TaskCursor | undefined;
    readonly events: JobEvents<E>;
    readonly result: Promise<R>;
    snapshots(listener: (snapshot: S, cursor: TaskCursor) => void): () => void;
    /** Rebuild business state from a fresh snapshot after a failed application. Never reruns work. */
    recover(): Promise<void>;
    /** Acceptance of the request only; result waits for cleanup. */
    abort(): Promise<void>;
}
export type RemoteMethod<F, E = Record<string, unknown>> =
    F extends Task<infer A, infer R, infer S>
        ? (...args: A) => Promise<RemoteJob<Awaited<R>, E, S>>
        : F extends (...args: infer A) => infer R
          ? (...args: A) => Promise<Awaited<R>>
          : never;
