import type { AgentEvent, AgentEventListener, UserCompact, UserInput, UserResume } from '@centlu/agent-core';
import { emit } from '~/electron/service.ts';
import { moduleContext } from '~/electron/thread/context.ts';
import { validateSessionId } from '../session/session-paths.ts';
import { ensureSession, getSession, replaceTitle } from '../session/session.sqlite.ts';
import { chatManager as manager } from './chat-manager.ts';
import { createChatCredentials, createChatOptions, chatInput } from './chat-options.ts';
import { ensureModelStorage, getModelProfile, getModelSelection } from '../model/model.sqlite.ts';
import { isThinkingLevel, type ModelSelection } from '../model/model.model.ts';
import type {
    ChatAttachmentInput,
    ChatRuntimeActivity,
    ChatRuntimeHistoryEvent,
    ChatRuntimeInputMode,
    ChatRuntimeRun,
    ChatRuntimeSnapshot,
} from './chatRuntime.events.ts';

const activeRuns = new Map<string, ChatRuntimeRun>();
const sessionSelections = new Map<string, string>();
const pendingSubmissions = new Set<string>();
const manualCompactions = new Set<string>();
let activityRevision = 0;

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
        if (delivery.type === 'context.compaction.started' && delivery.payload.trigger === 'manual') manualCompactions.add(sessionId);
        if (delivery.type === 'context.compaction.ended' && delivery.payload.trigger === 'manual') manualCompactions.delete(sessionId);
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

async function submit(
    sessionId: string,
    operation: UserInput | UserResume | UserCompact,
    selection?: ModelSelection,
    title = false,
): Promise<void> {
    let provisionalTitle: string | undefined;
    if (operation.kind === 'user-input') {
        // 会话标题不能为空；仅附件消息用首个附件名占位，真正的标题交给 Agent Core。
        const fallbackTitle = operation.prompt.trim() || operation.attachments.find(({ name }) => name.trim())?.name.trim() || '附件';
        provisionalTitle = ensureSession(sessionId, fallbackTitle.slice(0, 30)).title;
    }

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
    manager.bindListener(sessionId, {
        onEvent: (event) => moduleContext.run('chatRuntime', () => listener.onEvent(event)),
    });
    if (operation.kind !== 'user-compact') pendingSubmissions.add(sessionId);
    try {
        const result = await manager.submit({
            session: sessionId,
            options: config.options,
            credentials: config.credentials,
            operation,
            ...(title ? { title: true } : {}),
        });
        if (title && provisionalTitle && result.title) {
            void result.title
                .then(({ title: generated }) => {
                    if (!generated || generated === provisionalTitle) return;
                    if (!replaceTitle(sessionId, provisionalTitle, generated)) return;
                    return moduleContext.run('chatRuntime', () => emit.chatRuntime.title({ sessionId, title: generated }));
                })
                .catch(() => {});
        }
    } catch (error) {
        if (operation.kind !== 'user-compact') pendingSubmissions.delete(sessionId);
        throw error;
    }
}

export function canCompactChat(sessionId?: string): boolean {
    if (!sessionId) return false;
    validateSessionId(sessionId);
    return !activeRuns.has(sessionId) && !pendingSubmissions.has(sessionId) && !manualCompactions.has(sessionId) && !!getSession(sessionId);
}

export async function compactChat(sessionId?: string, selection?: ModelSelection): Promise<void> {
    if (!sessionId || !canCompactChat(sessionId)) throw new Error('COMPACTION_UNAVAILABLE');
    await submit(sessionId, { kind: 'user-compact' }, selection);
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

    async send(
        sessionId: string,
        prompt: string,
        mode: ChatRuntimeInputMode = 'steer',
        selection?: ModelSelection,
        attachments: ChatAttachmentInput[] = [],
        title = false,
    ): Promise<void> {
        validateSessionId(sessionId);
        if (typeof prompt !== 'string') throw new Error('INVALID_PROMPT');
        if (!prompt.trim() && !attachments.length) throw new Error('INVALID_PROMPT');
        if (mode !== 'steer' && mode !== 'aside' && mode !== 'followup') throw new Error('INVALID_INPUT_MODE');
        return submit(sessionId, chatInput(prompt, mode, attachments), selection, title);
    },

    async resume(sessionId: string, selection?: ModelSelection): Promise<void> {
        validateSessionId(sessionId);
        return submit(sessionId, { kind: 'user-resume' }, selection);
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
