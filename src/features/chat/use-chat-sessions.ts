import { useEffect, useSyncExternalStore } from 'react';
import { isDesktop } from '@/shared/lib/ipc.ts';
import { getChatSessionsSnapshot, refreshChatSessions, subscribeChatSessionChanges } from './model/new-session.ts';

export function useChatSessions() {
    useEffect(() => {
        if (isDesktop) void refreshChatSessions();
    }, []);
    return useSyncExternalStore(subscribeChatSessionChanges, getChatSessionsSnapshot, getChatSessionsSnapshot);
}
