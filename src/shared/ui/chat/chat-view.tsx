import {ChatArtifact, ChatInput, ChatSidebar, ChatWindow, useChat} from "@/features/chat";

export function ChatView({session = undefined}: { session?: string }) {
    const {} = useChat(session)

    return (
        <>
            <ChatSidebar/>
            <div>
                <ChatWindow/>
                <ChatInput/>
            </div>
            {session}
            <div>
                <ChatArtifact/>
            </div>
        </>
    )
}