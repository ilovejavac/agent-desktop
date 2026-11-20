import { chatHistoryFile } from '../chat/chat-history.ts';
import type { SessionStore } from './session.model.ts';
import { requestSessionTitle } from './session-title.ts';
import { create, deleteSession, list, replaceTitle } from './session.sqlite.ts';

export default {
    create({ id, title, storage }: Omit<SessionStore, 'storage'> & { storage?: string }): SessionStore {
        return create({ id, title, storage: storage ?? chatHistoryFile(id) });
    },
    async generateTitle(id: string, provisionalTitle: string, source: string): Promise<boolean> {
        if ([id, provisionalTitle, source].some((value) => typeof value !== 'string' || !value.trim())) {
            throw new Error('[session] id, title and source must be non-empty strings');
        }
        const title = await requestSessionTitle(source.slice(0, 2000));
        return title !== undefined && title !== provisionalTitle && replaceTitle(id, provisionalTitle, title);
    },
    delete: deleteSession,
    list,
};
