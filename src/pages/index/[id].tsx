import { ChatView } from '@/shared/ui/chat';

export default function ChatDetailPage() {
    const { id } = useParams<'id'>();

    return <ChatView session={id} />;
}
