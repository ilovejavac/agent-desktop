import { PromptInput } from '@/shared/ui/agents/prompt-input.tsx';

export function ChatInput({ busy, onSend, onStop }: { busy: boolean; onSend: (prompt: string) => void; onStop: () => void }) {
    return (
        <div className="mx-auto w-full max-w-3xl shrink-0 p-4">
            <PromptInput aria-label="消息" placeholder="输入消息" loading={busy} disabled={busy} onSubmit={onSend} onStop={onStop} />
        </div>
    );
}
