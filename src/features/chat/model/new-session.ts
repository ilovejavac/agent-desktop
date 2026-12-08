import { desktop, events, isDesktop } from '@/shared/lib/ipc.ts';
import type { SessionStore } from '~/service/session/session.model.ts';
import type { ChatAttachmentInput } from '~/service/chat/chatRuntime.events.ts';
import { chatDraftText, type ChatDraft, type ChatPrompt } from './draft.ts';
import { prepareUserPrompt } from './user-prompt.ts';

// Keep the initial message out of browser history so refresh/back never resends it.
type InitialPrompt = { prompt: string; attachments: ChatAttachmentInput[] };
const initialPrompts = new Map<string, Promise<InitialPrompt>>();
type SessionEntry = Pick<SessionStore, 'id' | 'title'>;

function isChatPrompt(input: string | ChatDraft | ChatPrompt): input is ChatPrompt {
    return typeof input === 'object' && input !== null && !Array.isArray(input) && 'draft' in input;
}

const pendingSessions = new Map<string, SessionEntry>();
let storedSessions: readonly SessionEntry[] = [];
let snapshot = { sessions: storedSessions, loaded: false, error: false };
let revision = 0;
const sessionChanges = new EventTarget();
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
let subscribedToTitles = false;

export function subscribeChatSessionChanges(listener: () => void): () => void {
    sessionChanges.addEventListener('change', listener);
    return () => sessionChanges.removeEventListener('change', listener);
}

export function getChatSessionsSnapshot() {
    return snapshot;
}

function publishSessions(error = snapshot.error, loaded = snapshot.loaded): void {
    snapshot = {
        sessions: [...[...pendingSessions.values()].reverse(), ...storedSessions.filter(({ id }) => !pendingSessions.has(id))],
        loaded,
        error,
    };
    sessionChanges.dispatchEvent(new Event('change'));
}

function applyChatSessionTitle(sessionId: string, title: string): void {
    const pending = pendingSessions.get(sessionId);
    if (pending) pendingSessions.set(sessionId, { ...pending, title });
    const index = storedSessions.findIndex((session) => session.id === sessionId);
    if (index >= 0) storedSessions = storedSessions.map((session) => (session.id === sessionId ? { ...session, title } : session));
    if (pending || index >= 0) publishSessions();
    else void refreshChatSessions();
}

function subscribeToSessionTitles(): void {
    if (subscribedToTitles || !isDesktop) return;
    subscribedToTitles = true;
    events.chatRuntime.title(({ sessionId, title }) => applyChatSessionTitle(sessionId, title));
}

export async function refreshChatSessions(): Promise<void> {
    const current = ++revision;
    try {
        const sessions = await desktop.session.list();
        if (current !== revision) return;
        storedSessions = sessions;
        publishSessions(false, true);
    } catch {
        if (current === revision) publishSessions(true);
    }
}

export function isChatSessionPending(id: string): boolean {
    return pendingSessions.has(id);
}

export async function deleteChatSession(id: string): Promise<void> {
    if (isChatSessionPending(id)) throw new Error('SESSION_PENDING');
    await desktop.session.delete(id);
    initialPrompts.delete(id);
    storedSessions = storedSessions.filter((session) => session.id !== id);
    void refreshChatSessions();
    publishSessions();
}

export function createChatSession(input: string | ChatDraft | ChatPrompt): string {
    if (!isDesktop) throw new Error('NOT_DESKTOP');
    subscribeToSessionTitles();
    const draft: string | ChatDraft = isChatPrompt(input) ? input.draft : input;
    const attachments: ChatAttachmentInput[] = isChatPrompt(input) ? input.attachments : [];
    const originalInput = chatDraftText(draft);
    // 会话表要求标题非空；仅附件消息用首个附件的原名做占位标题，AI 标题仍交给 Agent Core。
    const titleSource = originalInput.trim() || attachments.find(({ name }) => name.trim())?.name.trim() || '附件';
    const id = crypto.randomUUID();
    let title = '';
    let count = 0;
    for (const { segment } of segmenter.segment(titleSource.trim().replace(/\s+/g, ' '))) {
        title += segment;
        if (++count === 30) break;
    }
    title = title.trimEnd();
    const entry = { id, title };
    pendingSessions.set(id, entry);
    const pendingPrompt = desktop.session.create(entry).then(
        () => {
            pendingSessions.delete(id);
            storedSessions = [entry, ...storedSessions.filter((session) => session.id !== id)];
            publishSessions();
            void refreshChatSessions();
            return prepareUserPrompt(draft, attachments, desktop.textFile.write).then((prompt) => ({ prompt, attachments }));
        },
        (error: unknown) => {
            pendingSessions.delete(id);
            publishSessions();
            throw error;
        },
    );
    initialPrompts.set(id, pendingPrompt);
    void pendingPrompt.catch(() => {});
    publishSessions();
    return id;
}

export function hasInitialPrompt(id: string): boolean {
    return initialPrompts.has(id);
}

export async function takeInitialPromptPayload(
    id: string,
    ready: Promise<void>,
    signal: AbortSignal,
): Promise<InitialPrompt | undefined> {
    const pending = initialPrompts.get(id);
    if (!pending || signal.aborted) return;
    const [payload] = await Promise.all([pending, ready]);
    if (signal.aborted || initialPrompts.get(id) !== pending) return;
    initialPrompts.delete(id);
    return payload;
}

export async function takeInitialPrompt(id: string, ready: Promise<void>, signal: AbortSignal): Promise<string | undefined> {
    return (await takeInitialPromptPayload(id, ready, signal))?.prompt;
}
