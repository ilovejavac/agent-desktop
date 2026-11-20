import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { ChatSessionTitle, useChatSessions } from '@/features/chat';
import { ChatView } from '@/shared/ui/chat';
import { PageHeader } from '@/widgets/app-layout';

export default function ChatDetailPage() {
    const { t } = useTranslation();
    const { id } = useParams<'id'>();
    const { sessions } = useChatSessions();
    const title = sessions.find((session) => session.id === id)?.title;

    return id ? (
        <>
            <PageHeader title={title ? <ChatSessionTitle key={id} title={title} /> : t('nav.chat')} />
            <ChatView session={id} />
        </>
    ) : null;
}
