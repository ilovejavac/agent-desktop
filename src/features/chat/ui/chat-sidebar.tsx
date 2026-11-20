import { Ellipsis, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui/motion/dropdown-menu.tsx';
import { Loader } from '@/shared/ui/motion/loader.tsx';
import { NavList, NavSlot } from '@/widgets/app-layout';
import { deleteChatSession, isChatSessionPending } from '../model/new-session.ts';
import { chatSessionPath } from '../model/session-path.ts';
import { useActiveChatSessions } from '../use-active-chat-sessions.ts';
import { useChatSessions } from '../use-chat-sessions.ts';
import { ChatSessionTitle } from './chat-session-title.tsx';

export function ChatSidebar() {
    const { t } = useTranslation();
    const { sessions, error } = useChatSessions();
    const activeSessions = useActiveChatSessions(sessions.length > 0);
    const [deleting, setDeleting] = useState<{ session: (typeof sessions)[number]; index: number } | null>(null);
    const [deleteError, setDeleteError] = useState(false);
    const canDelete = (id: string) => !deleting && !activeSessions.has(id) && !isChatSessionPending(id);
    const exiting = deleting && !sessions.some(({ id }) => id === deleting.session.id) ? deleting : null;
    const visibleSessions = exiting ? sessions.toSpliced(exiting.index, 0, exiting.session) : sessions;

    async function handleDelete(id: string) {
        if (!canDelete(id)) return;
        const index = sessions.findIndex((session) => session.id === id);
        if (index < 0) return;
        setDeleting({ session: sessions[index], index });
        setDeleteError(false);
        try {
            await deleteChatSession(id);
        } catch {
            setDeleteError(true);
            setDeleting(null);
        }
    }

    if (!visibleSessions.length && !error) return null;
    return (
        <NavSlot>
            {error && (
                <p className="px-3 text-sm text-destructive" role="alert">
                    {t('chat.sessionListError')}
                </p>
            )}
            {deleteError && (
                <p className="px-3 text-sm text-destructive" role="alert">
                    {t('chat.deleteSessionError')}
                </p>
            )}
            {visibleSessions.length > 0 && (
                <nav aria-label={t('nav.chat')}>
                    <NavList
                        items={visibleSessions.map(({ id, title }) => ({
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
                            action: (
                                <DropdownMenu>
                                    <DropdownMenuTrigger>
                                        <button
                                            type="button"
                                            aria-label={t('chat.sessionActionsFor', { title })}
                                            className="grid size-6 place-items-center rounded-md text-muted-foreground opacity-0 group-hover/nav-item:opacity-100 hover:bg-foreground/6 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring data-[state=open]:bg-foreground/6 data-[state=open]:text-foreground data-[state=open]:opacity-100 motion-safe:transition-[opacity,background-color,color] motion-safe:duration-100">
                                            <Ellipsis className="size-3.5 fill-current" strokeWidth={1.75} aria-hidden="true" />
                                        </button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                        align="end"
                                        sideOffset={4}
                                        className="min-w-34 rounded-lg bg-popover p-[3px] text-popover-foreground shadow-[0_2px_5px_rgb(0_0_0/0.06),0_7px_18px_rgb(0_0_0/0.09)] [transform:none!important]">
                                        <DropdownMenuItem
                                            tone="destructive"
                                            disabled={!canDelete(id)}
                                            className="rounded-md px-2.5 text-[13px] leading-5"
                                            onSelect={() => void handleDelete(id)}>
                                            <Trash2 className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                                            {t('chat.deleteSession')}
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            ),
                        }))}
                        itemMotion={{
                            gap: 8,
                            exitingTo: exiting ? chatSessionPath(exiting.session.id) : undefined,
                            onExitComplete: () => setDeleting(null),
                        }}
                        variant="sub"
                    />
                </nav>
            )}
        </NavSlot>
    );
}
