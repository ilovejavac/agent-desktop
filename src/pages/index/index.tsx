import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { chatSessionPath, createChatSession } from '@/features/chat';
import { NewChatView } from '@/shared/ui/chat';
import { PageHeader } from '@/widgets/app-layout';

export default function ChatPage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { key, state } = useLocation();

    return (
        <>
            <PageHeader title={t('chat.newSession')} />
            <NewChatView
                focusRequest={state?.focusComposer ? key : undefined}
                onCreate={async (originalInput) => {
                    const id = createChatSession(originalInput);
                    await navigate(chatSessionPath(id));
                }}
            />
        </>
    );
}
