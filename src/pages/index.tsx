import { ChatSidebar } from '@/features/chat';

export default function ChatPage() {
    return (
        <div className="flex h-full min-h-0 flex-col overflow-hidden">
            <ChatSidebar />
            <Outlet />
        </div>
    );
}
