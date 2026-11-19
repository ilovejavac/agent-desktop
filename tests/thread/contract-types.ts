import { type JobId, type RemoteJob, type RemoteMethod, task } from '../../electron/thread/contract.ts';

const run = task(async (signal, input: string) => {
    signal.throwIfAborted();
    return input.length;
});
declare const remote: RemoteMethod<typeof run, { item: { text: string } }>;
const result: Promise<RemoteJob<number, { item: { text: string } }>> = remote('ok');
// @ts-expect-error framework injects signal
remote(new AbortController().signal, 'ok');
// @ts-expect-error business parameters retain their types
remote(123);
void result.then((job) => {
    const id: JobId<number, { item: { text: string } }> = job.id;
    job.events.item((payload) => {
        const text: string = payload.text;
        void text;
    });
    // @ts-expect-error incorrect event payload annotation
    job.events.item((payload: number) => {});
    // @ts-expect-error nonexistent event
    job.events.other(() => {});
    const value: Promise<number> = job.result;
    void id;
    void value;
});

const resumable = task.withSnapshot<{ items: string[] }>()(async (_signal, snapshot, text: string) => {
    snapshot.provide(() => snapshot.capture({ items: [text] }));
    // @ts-expect-error business snapshot contract cannot be replaced by an arbitrary event
    snapshot.capture({ index: 1 });
    return text.length;
});
declare const remoteResumable: RemoteMethod<typeof resumable, { item: string }>;
void remoteResumable('hello').then((job) => {
    job.snapshots((value, cursor) => {
        const items: string[] = value.items;
        const sequence: number = cursor.sequence;
        void items;
        void sequence;
    });
    // @ts-expect-error snapshots retain their own payload type
    job.snapshots((value: number) => {});
    const typed: JobId<number, { item: string }, { items: string[] }> = job.id;
    void typed;
});
