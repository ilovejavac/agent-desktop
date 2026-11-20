import { useEffect, useState } from 'react';
import { desktop, events, isDesktop, isThreadConnected, observeThreadConnection } from '@/shared/lib/ipc.ts';
import type { ChatRuntimeActivity } from '~/service/chat/chatRuntime.events.ts';

const emptySessions: ReadonlySet<string> = new Set();

export function useActiveChatSessions(enabled: boolean) {
    const [activeSessions, setActiveSessions] = useState(emptySessions);

    useEffect(() => {
        if (!isDesktop || !enabled) return;
        let generation = 0;
        let revision = -1;
        const apply = (activity: ChatRuntimeActivity) => {
            if (activity.revision <= revision) return;
            revision = activity.revision;
            setActiveSessions(activity.sessionIds.length ? new Set(activity.sessionIds) : emptySessions);
        };
        const refresh = () => {
            const current = ++generation;
            void desktop.chatRuntime.activity().then(
                (activity) => {
                    if (current === generation) apply(activity);
                },
                () => {},
            );
        };
        const unsubscribe = events.chatRuntime.activity(apply);
        const unobserve = observeThreadConnection('chatRuntime', (connected) => {
            if (connected) refresh();
            else {
                generation++;
                revision = -1;
                setActiveSessions(emptySessions);
            }
        });
        if (isThreadConnected('chatRuntime')) refresh();
        return () => {
            generation++;
            unsubscribe();
            unobserve();
        };
    }, [enabled]);

    return activeSessions;
}
