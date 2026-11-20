import { useTranslation } from 'react-i18next';
import { Loader } from '@/shared/ui/motion/loader.tsx';
import { NavList, NavSlot } from '@/widgets/app-layout';
import { chatSessionPath } from '../model/session-path.ts';
import { useActiveChatSessions } from '../use-active-chat-sessions.ts';
import { useChatSessions } from '../use-chat-sessions.ts';
import { ChatSessionTitle } from './chat-session-title.tsx';

export function ChatSidebar() {
    const { t } = useTranslation();
    const { sessions, error } = useChatSessions();
    const activeSessions = useActiveChatSessions(sessions.length > 0);

    if (!sessions.length && !error) return null;
    return (
        <NavSlot>
            {error && (
                <p className="px-3 text-sm text-destructive" role="alert">
                    {t('chat.sessionListError')}
                </p>
            )}
            {sessions.length > 0 && (
                <nav aria-label={t('nav.chat')}>
                    <NavList
                        items={sessions.map(({ id, title }) => ({
                            to: chatSessionPath(id),
                            label: title,
                            labelContent: <ChatSessionTitle title={title} />,
                            icon: '',
                            trailing: (
                                <span className="inline-flex size-4 shrink-0 items-center justify-center">
                                    {activeSessions.has(id) && (
                                        <Loader variant="spinner" size={14} speed={1.2} label={t('chat.sessionRunning')} />
                                    )}
                                </span>
                            ),
                        }))}
                        variant="sub"
                        className="gap-2"
                    />
                </nav>
            )}
        </NavSlot>
    );
}
