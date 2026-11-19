import {
    ChatArtifact,
    ChatInput,
    ChatSidebar,
    type ChatSourceFactory,
    ChatWindow,
    createDesktopChatSource,
    useChat,
} from '@/features/chat';

export function ChatView({
    session = '123',
    createSource = createDesktopChatSource,
}: {
    session?: string;
    createSource?: ChatSourceFactory;
}) {
    const chat = useChat(session);

    return (
        <>
            <ChatSidebar />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <ChatWindow state={chat.state} />
                <ChatInput
                    busy={chat.state.status === 'running'}
                    onSend={(prompt) => {
                        void chat.run((receive, signal) => createSource(prompt, session)(receive, signal));
                    }}
                    onStop={chat.stop}
                />
            </div>
            <div>
                <ChatArtifact />
            </div>
        </>
    );
}
