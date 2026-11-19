import { parentPort } from 'node:worker_threads';
import { serialize } from 'node:v8';
import type { DirectEvents } from '~/service.generated.ts';
import { directGroups } from '~/service.generated.ts';
import { channelOf } from '~/electron/ipc/channel.ts';
import { executionContext, moduleContext } from './context.ts';
import { TASK_EVENT_BYTES } from './contract.ts';

type Emitter<E> = { [G in keyof E]: { [K in keyof E[G]]: (payload: E[G][K]) => Promise<void> } };
let sequence = 0;
const pending = new Map<number, { resolve(): void; reject(error: unknown): void }>();
parentPort?.on('message', (message) => {
    if (message?.kind !== 'emit-ack') return;
    const request = pending.get(message.sequence);
    if (!request) return;
    pending.delete(message.sequence);
    if (message.error)
        request.reject(
            Object.assign(new Error(message.error), {
                code: message.error,
                name: message.error === 'ABORT_ERR' ? 'AbortError' : 'Error',
            }),
        );
    else request.resolve();
});
function request(message: Record<string, unknown>, transfer: ArrayBuffer[]): Promise<void> {
    const current = ++sequence;
    return new Promise((resolve, reject) => {
        pending.set(current, { resolve, reject });
        try {
            parentPort!.postMessage({ ...message, sequence: current }, transfer);
        } catch (error) {
            pending.delete(current);
            reject(error);
        }
    });
}
export const emit: Emitter<DirectEvents> = new Proxy({} as Emitter<DirectEvents>, {
    get: (_target, group: string) =>
        new Proxy(
            {},
            {
                get: (_group, event: string) => async (payload: unknown) => {
                    if (!parentPort || !directGroups.includes(group)) throw new Error('NOT_A_DIRECT_EVENT_GROUP');
                    if (group !== moduleContext.getStore())
                        throw Object.assign(new Error('EVENT_WRONG_MODULE'), { code: 'EVENT_WRONG_MODULE' });
                    const channel = channelOf(group, event, 'events');
                    const execution = executionContext.getStore();
                    if (!execution) {
                        parentPort.postMessage({ kind: 'event', channel, payload });
                        return;
                    }
                    if (execution.closed) throw Object.assign(new Error('JOB_TERMINAL'), { code: 'JOB_TERMINAL' });
                    execution.signal.throwIfAborted();
                    const identity = { id: execution.id, jobId: execution.jobId, channel };
                    // One serialization, before yielding. Buffer storage may be pooled, so transfer
                    // only a dedicated ArrayBuffer, never the serializer's potentially shared slab.
                    const encoded = serialize({ channel, payload });
                    if (encoded.byteLength > TASK_EVENT_BYTES)
                        throw Object.assign(new Error('EVENT_TOO_LARGE'), { code: 'EVENT_TOO_LARGE' });
                    const data = Uint8Array.from(encoded);
                    const eventSequence = ++execution.sequence;
                    await request({ kind: 'task-event', ...identity, eventSequence, data }, [data.buffer]);
                    execution.signal.throwIfAborted();
                },
            },
        ),
});
