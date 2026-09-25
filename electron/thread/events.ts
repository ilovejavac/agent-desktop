import { parentPort, workerData } from 'node:worker_threads';
import { serialize } from 'node:v8';
import type { DirectEvents } from '~/service.generated.ts';
import { directGroups } from '~/service.generated.ts';
import { channelOf } from '~/electron/ipc/channel.ts';
import { executionContext } from './context.ts';
type Emitter<E> = { [G in keyof E]: { [K in keyof E[G]]: (payload: E[G][K]) => Promise<void> } };
let sequence = 0;
const pending = new Map<number, { resolve(credit: number | undefined): void; reject(error: unknown): void }>();
parentPort?.on('message', message => {
    if (message?.kind !== 'emit-ack') return;
    const request = pending.get(message.sequence);
    if (!request) return;
    pending.delete(message.sequence);
    if (message.error) request.reject(Object.assign(new Error(message.error), {
        code: message.error, name: message.error === 'ABORT_ERR' ? 'AbortError' : 'Error',
    }));
    else request.resolve(message.credit);
});
function request(message: Record<string, unknown>): Promise<number | undefined> {
    const current = ++sequence;
    return new Promise((resolve, reject) => {
        pending.set(current, { resolve, reject });
        try { parentPort!.postMessage({ ...message, sequence: current }); }
        catch (error) { pending.delete(current); reject(error); }
    });
}
export const emit: Emitter<DirectEvents> = new Proxy({} as Emitter<DirectEvents>, {
    get: (_target, group: string) => new Proxy({}, {
        get: (_group, event: string) => async (payload: unknown) => {
            if (!parentPort || !directGroups.includes(group)) throw new Error('NOT_A_DIRECT_EVENT_GROUP');
            if (group !== workerData?.group) throw Object.assign(new Error('EVENT_WRONG_MODULE'), { code: 'EVENT_WRONG_MODULE' });
            const channel = channelOf(group, event, 'events');
            const execution = executionContext.getStore();
            if (!execution) { parentPort.postMessage({ kind: 'event', channel, payload }); return; }
            execution.signal.throwIfAborted();
            const identity = { id: execution.id, jobId: execution.jobId, channel };
            // Serialize once, before yielding: getters/mutation cannot change the credited payload.
            const data = serialize({ channel, payload });
            const credit = await request({ kind: 'emit-reserve', ...identity, bytes: data.byteLength });
            execution.signal.throwIfAborted();
            if (credit !== undefined) await request({ kind: 'task-event', ...identity, credit, data });
            execution.signal.throwIfAborted();
        },
    }),
});
