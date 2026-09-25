import { task, type RemoteMethod, type RemoteJob, type JobId } from '../../electron/thread/contract.ts';
const run = task(async (signal, input: string) => { signal.throwIfAborted(); return input.length; });
declare const remote: RemoteMethod<typeof run, { item: { text: string } }>;
const result: Promise<RemoteJob<number, { item: { text: string } }>> = remote('ok');
// @ts-expect-error framework injects signal
remote(new AbortController().signal, 'ok');
// @ts-expect-error business parameters retain their types
remote(123);
void result.then(job => {
    const id: JobId<number, { item: { text: string } }> = job.id;
    job.events.item(payload => { const text: string = payload.text; void text; });
    // @ts-expect-error incorrect event payload annotation
    job.events.item((payload: number) => {});
    // @ts-expect-error nonexistent event
    job.events.other(() => {});
    const value: Promise<number> = job.result;
    void id; void value;
});
