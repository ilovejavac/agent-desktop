import type { AgentEventDelivery } from '@centlu/agent-core';
import type { ChatEventSource } from './types.ts';

/** The caller supplies the actual task event channel; the renderer never assumes its name. */
export function createTaskChatSource(
    job: { result: Promise<unknown>; abort(): Promise<void> },
    subscribe: (receive: (event: AgentEventDelivery) => void) => () => void,
): ChatEventSource {
    return async (receive, signal) => {
        // result remains the task lifetime, including cleanup after cancellation.
        const abort = () => {
            void job.abort().catch(() => {});
        };
        let off: (() => void) | undefined;
        signal.addEventListener('abort', abort, { once: true });
        try {
            if (signal.aborted) abort();
            else off = subscribe(receive);
            await job.result;
            signal.throwIfAborted();
        } finally {
            signal.removeEventListener('abort', abort);
            off?.();
        }
    };
}
