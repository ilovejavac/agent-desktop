import type {
    ChatAttachmentInput,
    ChatRuntimeEvent,
    ChatRuntimeHistoryEvent,
    ChatRuntimeInputMode,
} from '~/service/chat/chatRuntime.events.ts';
import type { ModelSelection } from '~/service/model/model.model.ts';
import { desktop, events, observeThreadConnection } from '@/shared/lib/ipc.ts';
import { createChatState, reduceChatEvent, startChatRun } from './events.ts';
import { createHistoryState } from './history.ts';
import { isLatestRunResumable } from './run-output.ts';
import type { ChatSession } from './session.ts';

export const readDesktopChatHistory = (session: string) => desktop.chatRuntime.history(session);

type DesktopRequest = { requestId: string; prompt?: string; startedAt: number; runId?: string; admission: Promise<void> };

export function connectDesktopChat(chat: ChatSession, session: string, onError: (error?: unknown) => void) {
    let state = createChatState();
    let seen = new Set<string>();
    let request: DesktopRequest | undefined;
    let generation = 0;
    let disposed = false;
    let disconnected = false;
    let hasResumeContext = false;
    let buffered: ChatRuntimeEvent[] | undefined;
    let completedMessages = new Map<string, ChatRuntimeHistoryEvent>();

    const publish = () => {
        const visible =
            request && !request.runId
                ? startChatRun(state, `pending:${request.requestId}`, request.startedAt, {
                      prompt: request.prompt,
                      resumed: request.prompt === undefined,
                  })
                : state;
        const canResume = hasResumeContext && !disconnected && !buffered && !request && isLatestRunResumable(visible);
        chat.publish({ ...visible, canResume });
    };

    const apply = (event: ChatRuntimeEvent) => {
        if (seen.has(event.id)) return false;
        seen.add(event.id);
        if (event.type === 'message.ended' && event.payload.role === 'user') hasResumeContext = true;
        if (event.type === 'run.started' && request && !request.runId) {
            request = { ...request, runId: event.runId };
            state = startChatRun(state, event.runId, event.timestamp, { prompt: request.prompt, resumed: request.prompt === undefined });
        }
        state = reduceChatEvent(state, completedMessages.get(event.id) ?? event);
        completedMessages.delete(event.id);
        if (event.type === 'run.ended' && request?.runId === event.runId) request = undefined;
        return true;
    };

    const refreshContent = (runId: string) => {
        const current = generation;
        void desktop.chatRuntime
            .history(session)
            .then((history) => {
                if (current !== generation) return;
                for (const event of history) {
                    if (event.runId === runId && event.type === 'message.ended') state = reduceChatEvent(state, event);
                }
                publish();
            })
            .catch((error) => {
                if (current === generation) onError(error);
            });
    };

    const deliver = (event: ChatRuntimeEvent) => {
        const applied = apply(event);
        if (applied && event.type === 'run.ended') refreshContent(event.runId);
        return applied;
    };

    const unsubscribe = events.chatRuntime.event((event) => {
        if (disposed || disconnected || event.sessionId !== session) return;
        if (buffered) buffered.push(event);
        else if (deliver(event)) publish();
    });

    const restore = () => {
        const current = ++generation;
        const updates: ChatRuntimeEvent[] = (buffered = []);
        const restoring = desktop.chatRuntime.snapshot(session).then((snapshot) => {
            if (current !== generation) return;
            const active = snapshot.run;
            const history = snapshot.history.filter((event) => !active || event.runId !== active.runId);
            state = { ...createHistoryState(history), contextWindow: snapshot.contextWindow };
            hasResumeContext = snapshot.hasResumeContext;
            seen = new Set(history.map(({ id }) => id));
            request = undefined;
            completedMessages = new Map(
                snapshot.history
                    .filter((event) => active && event.runId === active.runId && event.type === 'message.ended')
                    .map((event) => [event.id, event]),
            );
            for (const event of active?.events ?? []) apply(event);
            for (const event of updates) deliver(event);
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
            publish();
        } else if (disconnected) {
            disconnected = false;
            ready = restore();
        }
    });

    const sendToRuntime = (
        prompt: string,
        mode: ChatRuntimeInputMode,
        selection: ModelSelection | undefined,
        attachments?: ChatAttachmentInput[],
        title = false,
    ) => {
        if (attachments?.length) {
            return title
                ? desktop.chatRuntime.send(session, prompt, mode, selection, attachments, true)
                : desktop.chatRuntime.send(session, prompt, mode, selection, attachments);
        }
        if (title) return desktop.chatRuntime.send(session, prompt, mode, selection, [], true);
        return desktop.chatRuntime.send(session, prompt, mode, selection);
    };

    const submit = async (
        prompt?: string,
        mode: ChatRuntimeInputMode = 'followup',
        selection?: ModelSelection,
        attachments?: ChatAttachmentInput[],
        title = false,
    ) => {
        const current = generation;
        await ready;
        if (disposed || disconnected || current !== generation || (request && !request.runId)) return false;
        if (prompt === undefined) {
            if (request || state.status === 'running' || !hasResumeContext || !isLatestRunResumable(state)) return false;
            const requestId = crypto.randomUUID();
            const admission = desktop.chatRuntime.resume(session, selection);
            request = { requestId, prompt, startedAt: Date.now(), admission };
            publish();
            try {
                await admission;
                return true;
            } catch (error) {
                if (current !== generation) return false;
                if (request?.requestId === requestId) request = undefined;
                publish();
                throw error;
            }
        }
        if (state.status === 'running' || request?.runId) {
            await sendToRuntime(prompt, mode, selection, attachments);
            return true;
        }
        const requestId = crypto.randomUUID();
        const admission = sendToRuntime(prompt, mode, selection, attachments, title);
        request = { requestId, prompt, startedAt: Date.now(), admission };
        publish();
        try {
            await admission;
            return true;
        } catch (error) {
            if (current !== generation) return false;
            if (request?.requestId === requestId) request = undefined;
            publish();
            throw error;
        }
    };

    return {
        get ready() {
            return ready;
        },
        send: (
            prompt: string,
            mode?: ChatRuntimeInputMode,
            selection?: ModelSelection,
            attachments?: ChatAttachmentInput[],
            title?: boolean,
        ) => submit(prompt, mode, selection, attachments, title),
        resume: (selection?: ModelSelection) => submit(undefined, undefined, selection),
        async stop() {
            const active = request;
            if (disposed || disconnected || (!active && state.status !== 'running')) return;
            const current = generation;
            await active?.admission;
            if (current === generation && request?.requestId === active?.requestId && (request || state.status === 'running')) {
                await desktop.chatRuntime.abort(session);
            }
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
