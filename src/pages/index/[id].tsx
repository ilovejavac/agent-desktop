import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router-dom';
import { ChatSessionTitle, useChatSessions } from '@/features/chat';
import { isDesktop } from '@/shared/lib/ipc.ts';
import { ChatView } from '@/shared/ui/chat';
import { PageHeader } from '@/widgets/app-layout';

export default function ChatDetailPage() {
    const { t } = useTranslation();
    const { id } = useParams<'id'>();
    const { sessions, loaded, error } = useChatSessions();
    const session = sessions.find((session) => session.id === id);

    if (loaded && !session) return <Navigate to="/" replace />;
    if (isDesktop && !session && !error) return null;

    return id ? (
        <>
            <PageHeader title={session ? <ChatSessionTitle key={id} title={session.title} /> : t('nav.chat')} />
            <ChatView session={id} />
        </>
    ) : null;
}
