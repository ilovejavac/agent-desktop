import { parentPort } from 'node:worker_threads';
import type { JobOperation } from './job-registry.ts';

export interface ThreadJob {
    readonly id: string;
    /** Cooperative check; true also means this registration no longer exists. */
    isCancelled(): Promise<boolean>;
    /** Idempotent for this registration; cannot delete a newer job with the same id. */
    finish(): Promise<void>;
}
let sequence = 0;
const pending = new Map<number, { resolve(value: unknown): void; reject(error: unknown): void }>();
parentPort?.on('message', message => {
    if (message?.kind !== 'job-control-result') return;
    const request = pending.get(message.requestId);
    if (!request) return;
    pending.delete(message.requestId);
    if (message.error) request.reject(Object.assign(new Error(message.error.message), { code: message.error.code }));
    else request.resolve(message.value);
});

function request<T>(operation: JobOperation, jobId: string, token?: number): Promise<T> {
    if (!parentPort) return Promise.reject(new Error('threadJobs requires a thread worker'));
    const port = parentPort;
    const requestId = ++sequence;
    return new Promise<T>((resolve, reject) => {
        pending.set(requestId, { resolve: value => resolve(value as T), reject });
        try { port.postMessage({ kind: 'job-control', requestId, operation, jobId, token }); }
        catch (error) { pending.delete(requestId); reject(error); }
    });
}

/** Module-scoped business control RPC: worker ↔ utility, never main.
 * Register explicitly and finish in finally. This does not reserve a pool execution slot.
 */
export const threadJobs = {
    async register(id: string): Promise<ThreadJob> {
        const token = await request<number>('register', id);
        return {
            id,
            isCancelled: () => request<boolean>('isCancelled', id, token),
            finish: () => request<void>('finish', id, token),
        };
    },
    /** true = cancellation recorded, not that the task has already stopped. */
    cancel: (id: string): Promise<boolean> => request<boolean>('cancel', id),
};
