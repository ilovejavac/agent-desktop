import { useEffect, useRef, useState } from 'react';
import { desktop } from '@/shared/lib/ipc.ts';
import { PromptInput, type PromptInputProps } from '@/shared/ui/agents/prompt-input.tsx';
import { prepareChatPrompt } from '../model/input-attachment.ts';

type ChatInputProps = Pick<PromptInputProps, 'disabled' | 'onStop'> & {
    busy?: boolean;
    saveLongInput?: boolean;
    onSend: (prompt: string, originalInput: string) => void | Promise<void | boolean>;
    onError?: (error?: unknown) => void;
};

export function ChatInput({ busy = false, saveLongInput = false, onSend, onError, disabled, onStop }: ChatInputProps) {
    const [draft, setDraft] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const pending = useRef(false);
    const mounted = useRef(false);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    const submit = async (prompt: string) => {
        if (pending.current) return;
        pending.current = true;
        setSubmitting(true);
        onError?.();
        try {
            const message = saveLongInput ? await prepareChatPrompt(draft, (text) => desktop.textFile.write(text)) : prompt;
            if (!mounted.current) return;
            if ((await onSend(message, draft)) !== false && mounted.current) setDraft('');
        } catch (error) {
            if (mounted.current) onError?.(error);
        } finally {
            pending.current = false;
            if (mounted.current) setSubmitting(false);
        }
    };

    return (
        <div className="mx-auto w-full max-w-3xl shrink-0 p-4">
            <PromptInput
                aria-label="消息"
                placeholder="输入消息"
                value={draft}
                onValueChange={setDraft}
                loading={busy}
                disabled={busy || disabled || submitting}
                onSubmit={submit}
                onStop={onStop}
            />
        </div>
    );
}
