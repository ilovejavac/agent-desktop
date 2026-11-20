import { useSyncExternalStore } from 'react';
import { getChatSession } from './model/session.ts';

export function useChat(session = 'default') {
    const chat = getChatSession(session);
    const state = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
    return {
        session,
        state,
        loadHistory: chat.loadHistory,
        restoreHistory: chat.restoreHistory,
        run: chat.run,
        receive: chat.receive,
        stop: chat.stop,
    };
}
