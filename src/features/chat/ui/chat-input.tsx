import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { desktop } from '@/shared/lib/ipc.ts';
import { ContextMeter } from '@/shared/ui/agents/context-meter.tsx';
import { PromptInput, type PromptInputProps } from '@/shared/ui/agents/prompt-input.tsx';
import { prepareChatPrompt } from '../model/input-attachment.ts';
import type { ChatUsage } from '../model/types.ts';

type ChatInputProps = Pick<PromptInputProps, 'disabled' | 'onStop'> & {
    busy?: boolean;
    saveLongInput?: boolean;
    contextWindow?: number;
    usage?: ChatUsage;
    onSend: (prompt: string, originalInput: string) => void | Promise<void | boolean>;
    showResume?: boolean;
    onResume?: () => Promise<void>;
    onError?: (error?: unknown) => void;
};

function ChatContextMeter({ usage, limit }: { usage: ChatUsage; limit: number }) {
    const { t, i18n } = useTranslation();
    const used = usage.contextTokens ?? usage.totalTokens;
    const keys = ['input', 'cacheRead', 'cacheWrite', 'output'] as const;
    const breakdown = keys.flatMap((key) => {
        const tokens = usage[key];
        return Number.isFinite(tokens) && tokens > 0 ? [{ key, tokens, label: t(`chat.contextMeter.${key}`) }] : [];
    });
    const segments = breakdown.reduce((total, segment) => total + segment.tokens, 0) === used
        ? breakdown
        : [{ key: 'total', tokens: used, label: t('chat.contextMeter.total') }];

    return (
        <ContextMeter
            limit={limit}
            segments={segments}
            formatTokens={new Intl.NumberFormat(i18n.resolvedLanguage).format}
            labels={{
                trigger: t('chat.contextMeter.trigger'),
                collapse: t('chat.contextMeter.collapse'),
                tokens: t('chat.contextMeter.tokens'),
                free: t('chat.contextMeter.free'),
                warning: t('chat.contextMeter.warning'),
                danger: t('chat.contextMeter.danger'),
                warningReached: t('chat.contextMeter.warningReached'),
            }}
        />
    );
}

export function ChatInput({ busy = false, saveLongInput = false, contextWindow, usage, onSend, showResume = false, onResume, onError, disabled, onStop }: ChatInputProps) {
    const { t } = useTranslation();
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

    const runAction = async (action: () => Promise<void>) => {
        if (pending.current) return;
        pending.current = true;
        setSubmitting(true);
        onError?.();
        try {
            await action();
        } catch (error) {
            if (mounted.current) onError?.(error);
        } finally {
            pending.current = false;
            if (mounted.current) setSubmitting(false);
        }
    };

    const submit = (prompt: string) => runAction(async () => {
        const message = saveLongInput ? await prepareChatPrompt(draft, (text) => desktop.textFile.write(text)) : prompt;
        if (!mounted.current) return;
        if ((await onSend(message, draft)) !== false && mounted.current) setDraft('');
    });

    return (
        <div className="mx-auto w-full max-w-3xl shrink-0 p-4">
            <PromptInput
                aria-label="消息"
                placeholder="输入消息"
                className="rounded-[22px] border-border/70 focus-within:border-border/70"
                value={draft}
                onValueChange={setDraft}
                loading={busy}
                disabled={busy || disabled || submitting}
                leadingAction={usage && contextWindow !== undefined && Number.isFinite(contextWindow) && contextWindow > 0
                    ? <ChatContextMeter usage={usage} limit={contextWindow} />
                    : undefined}
                onSubmit={submit}
                onStop={onStop}
                resumeAction={showResume ? {
                    label: t('chat.resume'),
                    title: t(onResume ? 'chat.resume' : 'chat.resumeUnavailable'),
                    onClick: onResume && (() => void runAction(onResume)),
                } : undefined}
            />
        </div>
    );
}
