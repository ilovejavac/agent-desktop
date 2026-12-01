import { createFileBasedHistoryAppendLoader, createManager, createMemoryAgentLife, createMemoryPendingStore, type AgentEvent, type AgentEventListener } from '@centlu/agent-core';
import { emit } from '~/electron/service.ts';
import { sessionStorageDirectory, validateSessionId } from '../session/session-paths.ts';
import { ensureSession, getSession } from '../session/session.sqlite.ts';
import { chatInput, chatOptions } from './chat-options.ts';
import type { ChatRuntimeActivity, ChatRuntimeEvent, ChatRuntimeHistoryEvent, ChatRuntimeRun, ChatRuntimeSnapshot } from './chatRuntime.events.ts';

const activeRuns = new Map<string, ChatRuntimeRun>();
const latestRuns = new Map<string, { id: string; hasText: boolean }>();
const pendingResumes = new Map<string, { previousRunId: string }>();
const resumeStarts = new Map<string, 'history' | 'live'>();
const pending = createMemoryPendingStore();
const historyStore = createFileBasedHistoryAppendLoader(sessionStorageDirectory());
const manager = createManager({
    ...pending,
    ...historyStore,
    append_history_to_store(sessionId, event) {
        return historyStore.append_history_to_store(sessionId, withResumeOrigin(event, 'history'));
    },
}, createMemoryAgentLife());
let activityRevision = 0;

function withResumeOrigin<Event extends ChatRuntimeEvent>(event: Event, channel: 'history' | 'live'): Event {
    if (event.type !== 'run.started') return event;
    const firstChannel = resumeStarts.get(event.id);
    if (firstChannel) {
        if (firstChannel !== channel) resumeStarts.delete(event.id);
    } else {
        const request = pendingResumes.get(event.sessionId);
        if (!request || request.previousRunId === event.runId) return event;
        pendingResumes.delete(event.sessionId);
        resumeStarts.set(event.id, channel);
    }
    return { ...event, resumed: true };
}

async function readActivity(): Promise<ChatRuntimeActivity> {
    const revision = activityRevision;
    const running = new Set(activeRuns.keys());
    const sessions = await manager.getActiveSessions();
    const sessionIds = sessions.map(({ sessionId }) => sessionId).filter((sessionId) => running.has(sessionId));
    return { revision, sessionIds };
}

function publishActivity(): void {
    activityRevision++;
    void readActivity()
        .then((activity) => emit.chatRuntime.activity(activity))
        .catch((error) => console.error('[chatRuntime:activity]', error));
}

function hasSavedUserInput(history: AgentEvent[]): boolean {
    return history.some((event) => event.type === 'message.ended' && event.payload.role === 'user' && !!event.payload.content?.length);
}

function resumableRunId(sessionId: string, history: AgentEvent[]): string | undefined {
    const started = history.findLast((event) => event.type === 'run.started');
    if (!started || activeRuns.has(sessionId) || !hasSavedUserInput(history)) return;

    const ended = history.findLast((event): event is Extract<AgentEvent, { type: 'run.ended' }> =>
        event.type === 'run.ended' && event.runId === started.runId);
    const latest = latestRuns.get(sessionId);
    if (latest && (latest.id !== started.runId || latest.hasText || !ended)) return;
    if (ended?.payload.status === 'succeeded') return;

    const hasText = history.some((event) => event.runId === started.runId && event.type === 'message.ended' &&
        event.payload.role === 'assistant' && event.payload.content?.some((part) => part.kind === 'text' && part.text.trim()));
    if (!hasText) return started.runId;
}

const listener: AgentEventListener = {
    async onEvent(delivery) {
        const event = withResumeOrigin(delivery, 'live');
        const { sessionId, runId } = event;
        const active = activeRuns.get(sessionId);
        if (event.type === 'run.started') {
            latestRuns.set(sessionId, { id: event.runId, hasText: false });
            activeRuns.set(sessionId, { runId: event.runId, events: [event] });
            publishActivity();
        } else if (active && active.runId === runId) {
            if (event.type === 'run.ended') {
                activeRuns.delete(sessionId);
                publishActivity();
            } else {
                active.events.push(event);
                if (event.type === 'message.delta' && event.payload.kind === 'text' && event.payload.delta.trim()) {
                    latestRuns.get(sessionId)!.hasText = true;
                }
            }
        }
        await emit.chatRuntime.event(event);
    },
};

async function submit(sessionId: string, prompt?: string): Promise<void> {
    let resumeRequest: { previousRunId: string } | undefined;
    if (prompt !== undefined) {
        ensureSession(sessionId, prompt.trim().slice(0, 30));
        pendingResumes.delete(sessionId);
    } else {
        const previousRunId = getSession(sessionId) && resumableRunId(sessionId, await historyStore.load_history_from_store(sessionId));
        if (!previousRunId || pendingResumes.has(sessionId)) throw new Error('SESSION_NOT_RESUMABLE');
        resumeRequest = { previousRunId };
        pendingResumes.set(sessionId, resumeRequest);
    }

    manager.bindListener(sessionId, listener);
    try {
        await manager.submit({
            session: sessionId,
            options: chatOptions,
            operation: prompt === undefined ? { kind: 'user-resume' } : chatInput(prompt),
        });
    } catch (error) {
        if (resumeRequest && pendingResumes.get(sessionId) === resumeRequest) pendingResumes.delete(sessionId);
        await pending.recall_pending_messages(sessionId);
        throw error;
    }
}

export default {
    activity: readActivity,

    async history(sessionId: string): Promise<ChatRuntimeHistoryEvent[]> {
        validateSessionId(sessionId);
        return getSession(sessionId) ? historyStore.load_history_from_store(sessionId) : [];
    },

    async snapshot(sessionId: string): Promise<ChatRuntimeSnapshot> {
        validateSessionId(sessionId);
        for (;;) {
            const active = activeRuns.get(sessionId);
            const history = getSession(sessionId) ? await historyStore.load_history_from_store(sessionId) : [];
            if (active !== activeRuns.get(sessionId)) continue;
            const snapshot = { history, hasResumeContext: hasSavedUserInput(history), contextWindow: chatOptions.setting.contextWindow };
            if (!active) return snapshot;
            return { ...snapshot, run: { runId: active.runId, events: [...active.events] } };
        }
    },

    async send(sessionId: string, prompt: string): Promise<void> {
        validateSessionId(sessionId);
        if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('INVALID_PROMPT');
        return submit(sessionId, prompt);
    },

    async resume(sessionId: string): Promise<void> {
        validateSessionId(sessionId);
        return submit(sessionId);
    },

    async abort(sessionId: string): Promise<void> {
        validateSessionId(sessionId);
        await manager.submit({ session: sessionId, options: chatOptions, operation: { kind: 'user-interrupt' } });
    },
};
