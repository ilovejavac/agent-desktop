import { desktop, events, type RemoteJob } from '../../src/shared/lib/ipc.ts';
import { useJob } from '../../src/shared/lib/use-job.ts';

const normal: Promise<string> = desktop.app.ping();
const accepted: Promise<string> = desktop.chatRuntime.send('session-1', 'hello');
events.chatRuntime.event((update) => {
    const sessionId: string = update.sessionId;
    if ('event' in update) void update.event.type;
    void sessionId;
});
// @ts-expect-error the runtime accepts a string prompt
void desktop.chatRuntime.send('session-1', 123);
const task: Promise<RemoteJob<number, { item: { index: number; text: string }; done: { total: number; elapsedMs: number } }>> =
    desktop.automation.produce('hello', 3);
// @ts-expect-error task call accepts business args, not an injected signal
void desktop.automation.produce(new AbortController().signal, 'hello', 3);
// @ts-expect-error task is not a plain result
const wrong: Promise<number> = desktop.automation.produce('hello', 3);
declare const saved: string;
const restored = useJob<typeof desktop.automation.produce>(saved);
restored.job?.events.item((payload) => {
    const index: number = payload.index;
    void index;
});
const handle: Promise<RemoteJob> = task; // a control-only reference needs no method type expansion
void normal;
void accepted;
void task;
void wrong;
void handle;
