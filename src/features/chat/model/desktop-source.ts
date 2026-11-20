import { desktop, events, observeThreadConnection } from '@/shared/lib/ipc.ts';
import type { Events } from '~/service/chat/chatRuntime.events.ts';
import { createChatState, finishChatState, reduceChatEvent } from './events.ts';
import { createHistoryState } from './history.ts';
import type { ChatSession } from './session.ts';
import type { ChatSourceFactory, ChatState } from './types.ts';

export const readDesktopChatHistory = (session: string) => desktop.chatRuntime.history(session);

type ChatUpdate = Events['event'];

interface DesktopRequest {
    state: ChatState;
    settled?: boolean;
    admission?: Promise<string>;
}

function startDesktopRequest(): DesktopRequest {
    return { state: reduceChatEvent(createChatState(), { type: 'agent_start' }) };
}

function composeDesktopState(history: ChatState, requests: Map<string, DesktopRequest>): ChatState {
    const messages = [...history.messages];
    const runs = [...history.runs];
    let turn = history.turn;
    let latest = history;
    let active: ChatState | undefined;
    for (const [requestId, { state, settled }] of requests) {
        const offset = messages.length;
        for (const message of state.messages) {
            messages.push({ ...message, id: `request:${requestId}:${message.id}`, turn: turn + message.turn });
        }
        for (const run of state.runs) runs.push({ ...run, startMessage: offset + run.startMessage });
        turn += state.turn;
        latest = state;
        if (!settled) active ??= state;
    }
    return {
        ...history,
        messages,
        runs,
        turn,
        nextMessage: messages.length,
        runStart: runs.at(-1)?.startMessage ?? 0,
        status: active ? 'running' : latest.status,
        error: active ? active.error : latest.error,
        activity: (active ?? latest).activity,
    };
}

export function connectDesktopChat(chat: ChatSession, session: string, onError: (error?: unknown) => void) {
    let history = createChatState();
    const requests = new Map<string, DesktopRequest>();
    let sequence = 0;
    let generation = 0;
    let disposed = false;
    let disconnected = false;
    let buffered: ChatUpdate[] | undefined;

    const publish = () => chat.publish(composeDesktopState(history, requests));
    const apply = (update: ChatUpdate) => {
        if (update.sequence <= sequence) return false;
        sequence = update.sequence;
        const request = requests.get(update.requestId) ?? startDesktopRequest();
        if ('event' in update) {
            request.state = reduceChatEvent(request.state, update.event);
        } else {
            request.state = finishChatState(request.state, update.status, update.status === 'error' ? update.error : undefined);
            request.settled = true;
        }
        requests.set(update.requestId, request);
        return true;
    };
    const unsubscribe = events.chatRuntime.event((update) => {
        if (disposed || disconnected || update.sessionId !== session) return;
        if (buffered) buffered.push(update);
        else if (apply(update)) publish();
    });

    const restore = () => {
        const current = ++generation;
        const updates: ChatUpdate[] = (buffered = []);
        const restoring = desktop.chatRuntime.snapshot(session).then((snapshot) => {
            if (current !== generation) return;
            history = createHistoryState(snapshot.history);
            requests.clear();
            for (const { requestId, state } of snapshot.requests) requests.set(requestId, { state });
            sequence = snapshot.sequence;
            for (const update of updates) apply(update);
            buffered = undefined;
            publish();
            onError();
        });
        void restoring.catch((error) => {
            if (current !== generation) return;
            buffered = undefined;
            onError(error);
        });
        return restoring;
    };

    let ready = restore();
    const unobserve = observeThreadConnection('chatRuntime', (connected) => {
        if (!connected) {
            disconnected = true;
            generation++;
            buffered = undefined;
        } else if (disconnected) {
            disconnected = false;
            ready = restore();
        }
    });
    const activeRequest = () => [...requests].find(([, request]) => !request.settled);

    return {
        get ready() {
            return ready;
        },
        async send(prompt: string) {
            const current = generation;
            await ready;
            if (disposed || disconnected || current !== generation || activeRequest()) return false;
            const requestId = crypto.randomUUID();
            const request = startDesktopRequest();
            requests.set(requestId, request);
            publish();
            try {
                request.admission = desktop.chatRuntime.send(session, prompt, requestId);
                await request.admission;
                return true;
            } catch (error) {
                if (current !== generation) return false;
                if (requests.get(requestId) === request && !request.settled) requests.delete(requestId);
                publish();
                throw error;
            }
        },
        async stop() {
            const active = activeRequest();
            if (!active || disposed || disconnected) return;
            const [requestId, request] = active;
            const current = generation;
            await request.admission;
            if (current === generation && !request.settled) await desktop.chatRuntime.abort(session, requestId);
        },
        dispose() {
            disposed = true;
            generation++;
            buffered = undefined;
            unobserve();
            unsubscribe();
        },
    };
}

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
