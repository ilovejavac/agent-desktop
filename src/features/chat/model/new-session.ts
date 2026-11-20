import { desktop, isDesktop } from '@/shared/lib/ipc.ts';
import type { SessionStore } from '~/service/session/session.model.ts';
import { prepareChatPrompt } from './input-attachment.ts';

// Keep the initial message out of browser history so refresh/back never resends it.
const initialPrompts = new Map<string, Promise<string>>();
type SessionEntry = Pick<SessionStore, 'id' | 'title'>;

const pendingSessions = new Map<string, SessionEntry>();
let storedSessions: readonly SessionEntry[] = [];
let snapshot = { sessions: storedSessions, loaded: false, error: false };
let revision = 0;
const sessionChanges = new EventTarget();
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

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

export function createChatSession(originalInput: string): string {
    if (!isDesktop) throw new Error('NOT_DESKTOP');
    const id = crypto.randomUUID();
    let title = '';
    let count = 0;
    for (const { segment } of segmenter.segment(originalInput.trim().replace(/\s+/g, ' '))) {
        title += segment;
        if (++count === 30) break;
    }
    title = title.trimEnd();
    const entry = { id, title };
    pendingSessions.set(id, entry);
    const prompt = desktop.session.create(entry).then(
        () => {
            pendingSessions.delete(id);
            storedSessions = [entry, ...storedSessions.filter((session) => session.id !== id)];
            publishSessions();
            void refreshChatSessions();
            void desktop.session
                .generateTitle(id, title, originalInput.trimStart().slice(0, 2000))
                .then((changed) => {
                    if (changed) void refreshChatSessions();
                })
                .catch(() => {});
            return prepareChatPrompt(originalInput, (text) => desktop.textFile.write(text));
        },
        (error: unknown) => {
            pendingSessions.delete(id);
            publishSessions();
            throw error;
        },
    );
    initialPrompts.set(id, prompt);
    void prompt.catch(() => {});
    publishSessions();
    return id;
}

export function hasInitialPrompt(id: string): boolean {
    return initialPrompts.has(id);
}

export async function takeInitialPrompt(id: string, ready: Promise<void>, signal: AbortSignal): Promise<string | undefined> {
    const pending = initialPrompts.get(id);
    if (!pending || signal.aborted) return;
    const [prompt] = await Promise.all([pending, ready]);
    if (signal.aborted || initialPrompts.get(id) !== pending) return;
    initialPrompts.delete(id);
    return prompt;
}
