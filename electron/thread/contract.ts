const taskMarker = Symbol.for('wali.task');
export type Task<A extends unknown[] = any[], R = unknown> =
    ((signal: AbortSignal, ...args: A) => R) & { readonly [taskMarker]: true };

/** The returned/awaited promise is the entire execution lifetime. */
export function task<A extends unknown[], R>(work: (signal: AbortSignal, ...args: A) => R): Task<A, R> {
    return Object.assign((signal: AbortSignal, ...args: A): R => work(signal, ...args), { [taskMarker]: true as const });
}
export function isTask(value: unknown): value is Task {
    return typeof value === 'function' && (value as Task)[taskMarker] === true;
}

export type JobState = 'queued' | 'running' | 'cancelling' | 'succeeded' | 'failed' | 'cancelled';
declare const jobType: unique symbol;
export type JobId<R = unknown, E = Record<string, unknown>> = string & { readonly [jobType]: { result: R; events: E } };
export type JobEvents<E> = { [K in keyof E]: (listener: (payload: E[K]) => void) => () => void };
export interface RemoteJob<R = unknown, E = Record<string, unknown>> {
    readonly id: JobId<R, E>;
    readonly state: JobState;
    readonly events: JobEvents<E>;
    readonly result: Promise<R>;
    /** Acceptance of the request only; result waits for cleanup. */
    abort(): Promise<void>;
}
export type RemoteMethod<F, E = Record<string, unknown>> =
    F extends Task<infer A, infer R> ? (...args: A) => Promise<RemoteJob<Awaited<R>, E>> :
    F extends (...args: infer A) => infer R ? (...args: A) => Promise<Awaited<R>> : never;
