import { type AgentEvent, type AgentEventListener, createManagerBuilder } from '@centlu/agent-core';
import { emit } from '~/electron/service.ts';
import { sessionStorageDirectory, validateSessionId } from '../session/session-paths.ts';
import { ensureSession, getSession } from '../session/session.sqlite.ts';
import { createChatCredentials, createChatOptions, chatInput } from './chat-options.ts';
import { ensureModelStorage, getModelProfile, getModelSelection } from '../model/model.sqlite.ts';
import { isThinkingLevel, type ModelSelection } from '../model/model.model.ts';
import type {
    ChatRuntimeActivity,
    ChatRuntimeHistoryEvent,
    ChatRuntimeInputMode,
    ChatRuntimeRun,
    ChatRuntimeSnapshot,
} from './chatRuntime.events.ts';

const activeRuns = new Map<string, ChatRuntimeRun>();
const sessionSelections = new Map<string, string>();
const pendingSubmissions = new Set<string>();
let activityRevision = 0;
const manager = createManagerBuilder(sessionStorageDirectory())
    .prompt({
        append: { path: '/Users/lucheng/project/monorepo/wali/wali-client/service/chat/system.md' },
    })
    .build();

function runtimeConfig(selection?: ModelSelection) {
    ensureModelStorage();
    const selected = selection ?? getModelSelection();
    if (!selected) throw new Error('MODEL_NOT_CONFIGURED');
    if (!isThinkingLevel(selected.thinkingLevel)) throw new Error('INVALID_MODEL_SELECTION');
    const profile = getModelProfile(selected.modelId);
    if (!profile) throw new Error('MODEL_NOT_FOUND');
    return {
        selection: selected,
        options: createChatOptions(profile, selected.thinkingLevel),
        credentials: createChatCredentials(profile),
        contextWindow: profile.contextWindow,
        signature: JSON.stringify({ ...profile, thinkingLevel: selected.thinkingLevel }),
    };
}

async function loadHistory(sessionId: string): Promise<ChatRuntimeHistoryEvent[]> {
    return getSession(sessionId) ? manager.loadHistory(sessionId) : [];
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

const listener: AgentEventListener = {
    async onEvent(delivery) {
        const { sessionId, runId } = delivery;
        const active = activeRuns.get(sessionId);
        if (delivery.type === 'run.started') {
            pendingSubmissions.delete(sessionId);
            activeRuns.set(sessionId, { runId: delivery.runId, events: [delivery] });
            publishActivity();
        } else if (active && active.runId === runId) {
            if (delivery.type === 'run.ended') {
                activeRuns.delete(sessionId);
                publishActivity();
            } else {
                active.events.push(delivery);
            }
        }
        await emit.chatRuntime.event(delivery);
    },
};

async function submit(sessionId: string, prompt?: string, mode: ChatRuntimeInputMode = 'steer', selection?: ModelSelection): Promise<void> {
    if (prompt !== undefined) ensureSession(sessionId, prompt.trim().slice(0, 30));

    const config = runtimeConfig(selection);
    const signature = config.signature;
    const previousSignature = sessionSelections.get(sessionId);
    if (previousSignature && previousSignature !== signature) {
        if (activeRuns.has(sessionId) || pendingSubmissions.has(sessionId)) {
            throw new Error('请等待当前回复结束后再切换模型或思考强度');
        }
        await manager.close(sessionId);
    }
    sessionSelections.set(sessionId, signature);
    manager.bindListener(sessionId, listener);
    pendingSubmissions.add(sessionId);
    try {
        await manager.submit({
            session: sessionId,
            options: config.options,
            credentials: config.credentials,
            operation: prompt === undefined ? { kind: 'user-resume' } : chatInput(prompt, mode),
        });
    } catch (error) {
        pendingSubmissions.delete(sessionId);
        throw error;
    }
}

export default {
    activity: readActivity,

    async history(sessionId: string): Promise<ChatRuntimeHistoryEvent[]> {
        validateSessionId(sessionId);
        return loadHistory(sessionId);
    },

    async snapshot(sessionId: string): Promise<ChatRuntimeSnapshot> {
        validateSessionId(sessionId);
        for (;;) {
            const active = activeRuns.get(sessionId);
            const history = await loadHistory(sessionId);
            if (active !== activeRuns.get(sessionId)) continue;
            const snapshot = { history, hasResumeContext: hasSavedUserInput(history), contextWindow: runtimeConfig().contextWindow };
            if (!active) return snapshot;
            return { ...snapshot, run: { runId: active.runId, events: [...active.events] } };
        }
    },

    async send(sessionId: string, prompt: string, mode: ChatRuntimeInputMode = 'steer', selection?: ModelSelection): Promise<void> {
        validateSessionId(sessionId);
        if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('INVALID_PROMPT');
        if (mode !== 'steer' && mode !== 'aside' && mode !== 'followup') throw new Error('INVALID_INPUT_MODE');
        return submit(sessionId, prompt, mode, selection);
    },

    async resume(sessionId: string, selection?: ModelSelection): Promise<void> {
        validateSessionId(sessionId);
        return submit(sessionId, undefined, 'steer', selection);
    },

    async abort(sessionId: string): Promise<void> {
        validateSessionId(sessionId);
        const config = runtimeConfig();
        await manager.submit({
            session: sessionId,
            options: config.options,
            credentials: config.credentials,
            operation: { kind: 'user-interrupt' },
        });
    },
};
