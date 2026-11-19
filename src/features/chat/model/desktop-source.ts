import { desktop, events, observeThreadConnection } from '@/shared/lib/ipc.ts';
import type { ChatSourceFactory } from './types.ts';

export const createDesktopChatSource: ChatSourceFactory = (prompt, session) => async (receive, signal) => {
    signal.throwIfAborted();
    const requestId = crypto.randomUUID();
    const settled = Promise.withResolvers<void>();
    void settled.promise.catch(() => {});
    const unsubscribe = events.chatRuntime.event((update) => {
        if (update.sessionId !== session || update.requestId !== requestId) return;
        if ('event' in update) receive(update.event);
        else if (update.status === 'error') settled.reject(new Error(update.error));
        else {
            if (update.status === 'cancelled') receive({ type: 'done', aborted: true });
            settled.resolve();
        }
    });
    const unobserve = observeThreadConnection('chatRuntime', (connected) => {
        if (!connected) settled.reject(new Error('Chat runtime disconnected'));
    });
    const abort = () => {
        void desktop.chatRuntime.abort(session, requestId).catch(settled.reject);
    };
    try {
        await desktop.chatRuntime.send(session, prompt, requestId);
        if (signal.aborted) abort();
        else signal.addEventListener('abort', abort, { once: true });
        await settled.promise;
        signal.throwIfAborted();
    } finally {
        signal.removeEventListener('abort', abort);
        unobserve();
        unsubscribe();
    }
};
