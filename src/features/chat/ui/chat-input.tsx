import { BrainCircuit, Circle, Database } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModelChooser, ModelSelection, ThinkingLevel } from '~/service/model/model.model.ts';
import { desktop, isDesktop } from '@/shared/lib/ipc.ts';
import { ContextMeter } from '@/shared/ui/agents/context-meter.tsx';
import { PromptInput, type PromptInputProps } from '@/shared/ui/agents/prompt-input.tsx';
import { ThinkingLevelLabel } from '@/shared/ui/agents/thinking-level-label.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/shared/ui/motion/select.tsx';
import type { ChatRuntimeInputMode } from '~/service/chat/chatRuntime.events.ts';
import { prepareChatPrompt } from '../model/input-attachment.ts';
import type { ChatUsage } from '../model/types.ts';

type ChatInputProps = Pick<PromptInputProps, 'disabled' | 'onStop'> & {
    focusRequest?: string;
    busy?: boolean;
    allowWhileBusy?: boolean;
    saveLongInput?: boolean;
    contextWindow?: number;
    usage?: ChatUsage;
    onSend: (
        prompt: string,
        originalInput: string,
        mode: ChatRuntimeInputMode,
        selection?: ModelSelection,
    ) => void | Promise<void | boolean>;
    showResume?: boolean;
    onResume?: (selection?: ModelSelection) => Promise<void>;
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
    const segments =
        breakdown.reduce((total, segment) => total + segment.tokens, 0) === used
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
            className="[&>div[aria-hidden]]:h-6 [&>button]:h-6 [&>button]:gap-1 [&>button]:px-2 [&>button]:text-[10px] [&_svg]:size-3"
        />
    );
}

function ChatUsageSummary({ usage }: { usage?: ChatUsage }) {
    const { i18n } = useTranslation();
    const tokens = usage ? (usage.contextTokens ?? usage.totalTokens) : undefined;
    const cacheTotal = usage ? usage.input + usage.cacheRead : 0;
    const cachePercent = usage ? (cacheTotal > 0 ? Math.round((usage.cacheRead / cacheTotal) * 100) : 0) : undefined;
    const formatTokens = new Intl.NumberFormat('en', {
        notation: 'compact',
        maximumFractionDigits: 1,
    }).format;
    const cacheLabel = i18n.resolvedLanguage === 'en' ? 'Cache' : '缓存';
    const tokenLabel = tokens === undefined ? '—' : formatTokens(tokens);
    const cacheValue = cachePercent === undefined ? '—' : `${cachePercent}%`;

    return (
        <div
            aria-label={`${tokenLabel} · ${cacheLabel} ${cacheValue}`}
            className="inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[10px] leading-4 text-muted-foreground">
            <Database aria-hidden="true" className="size-3 shrink-0" />
            <span className="font-500 tabular-nums text-foreground/80">{tokenLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{cacheLabel}</span>
            <span className="font-500 tabular-nums text-foreground/80">{cacheValue}</span>
        </div>
    );
}

function ChatContextPlaceholder() {
    const { i18n } = useTranslation();
    const label = i18n.resolvedLanguage === 'en' ? 'Context usage unavailable' : '上下文用量不可用';

    return (
        <span
            aria-label={label}
            className="inline-flex h-6 items-center gap-1.5 whitespace-nowrap text-[10px] leading-4 text-muted-foreground">
            <Circle aria-hidden="true" className="size-3 shrink-0" />
            <span>--%</span>
        </span>
    );
}

const thinkingLevels: ThinkingLevel[] = ['none', 'low', 'medium', 'high', 'xHigh', 'max', 'ultra'];
const thinkingKeys: Record<ThinkingLevel, string> = {
    none: 'thinkingNone',
    low: 'thinkingLow',
    medium: 'thinkingMedium',
    high: 'thinkingHigh',
    xHigh: 'thinkingExtraHigh',
    max: 'thinkingMax',
    ultra: 'thinkingUltra',
};

export function ChatInput({
    focusRequest,
    busy = false,
    allowWhileBusy = false,
    saveLongInput = false,
    contextWindow,
    usage,
    onSend,
    showResume = false,
    onResume,
    onError,
    disabled,
    onStop,
}: ChatInputProps) {
    const { t } = useTranslation();
    const [draft, setDraft] = useState('');
    const [modelChooser, setModelChooser] = useState<ModelChooser>();
    const [selection, setSelection] = useState<ModelSelection>();
    const [modelLoaded, setModelLoaded] = useState(!isDesktop);
    const [submitting, setSubmitting] = useState(false);
    const inputContainer = useRef<HTMLDivElement>(null);
    const focusedRequest = useRef<string>(undefined);
    const pending = useRef(false);
    const mounted = useRef(false);
    const selectionWrite = useRef<Promise<void>>(Promise.resolve());
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;
    const modelUnavailable = isDesktop && (!modelLoaded || !modelChooser?.choices.length);
    const inputDisabled = disabled || submitting || modelUnavailable || (busy && !allowWhileBusy);

    useLayoutEffect(() => {
        if (!focusRequest || focusedRequest.current === focusRequest || inputDisabled) return;
        const textarea = inputContainer.current?.querySelector('textarea');
        if (!textarea) return;
        textarea.focus({ preventScroll: true });
        focusedRequest.current = focusRequest;
    }, [focusRequest, inputDisabled]);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    useEffect(() => {
        if (!isDesktop) return;
        let current = true;
        void desktop.model
            .chooser()
            .then((catalog) => {
                if (!current) return;
                setModelChooser(catalog);
                setSelection(catalog.selection);
                setModelLoaded(true);
            })
            .catch((error) => {
                if (current) {
                    setModelLoaded(true);
                    onErrorRef.current?.(error);
                }
            });
        return () => {
            current = false;
        };
    }, []);

    const changeSelection = (next: ModelSelection) => {
        setSelection(next);
        const write = selectionWrite.current
            .catch(() => undefined)
            .then(() => desktop.model.select(next))
            .then(setModelChooser);
        selectionWrite.current = write;
        void write.catch((error) => onErrorRef.current?.(error));
    };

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

    const submit = (prompt: string) =>
        runAction(async () => {
            await selectionWrite.current;
            const message = saveLongInput ? await prepareChatPrompt(draft, (text) => desktop.textFile.write(text)) : prompt;
            if (!mounted.current) return;
            if ((await onSend(message, draft, busy && allowWhileBusy ? 'steer' : 'followup', selection)) !== false && mounted.current) {
                setDraft('');
            }
        });

    const selectedChoice = modelChooser?.choices.find((choice) => choice.modelId === selection?.modelId);
    const contextLimit = selectedChoice?.contextWindow ?? contextWindow;
    const modelOptions = modelChooser?.choices.map((choice) => ({ value: choice.modelId, label: choice.name }));
    const availableThinkingLevels = selectedChoice?.thinkingLevels?.length ? selectedChoice.thinkingLevels : thinkingLevels;
    const thinkingControl = modelChooser && selection ? (
        availableThinkingLevels.length === 1 ? (
            <span
                aria-label={`${t('chat.thinkingSelector')}: ${t(`common.${thinkingKeys[availableThinkingLevels[0]]}`)}`}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl px-2 text-xs text-muted-foreground">
                <BrainCircuit aria-hidden="true" className="size-3.5 shrink-0" />
                <ThinkingLevelLabel level={availableThinkingLevels[0]}>
                    {t(`common.${thinkingKeys[availableThinkingLevels[0]]}`)}
                </ThinkingLevelLabel>
            </span>
        ) : (
            <Select
                value={selection.thinkingLevel}
                disabled={disabled || busy}
                onValueChange={(thinkingLevel) => changeSelection({ ...selection, thinkingLevel: thinkingLevel as ThinkingLevel })}
                animated={false}
                className="shrink-0">
                <SelectTrigger className="h-8 w-auto rounded-xl border-0 bg-transparent px-2 py-0 text-xs hover:bg-muted focus-visible:ring-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                        <BrainCircuit aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="sr-only">{t('chat.thinkingSelector')}: </span>
                        <ThinkingLevelLabel level={selection.thinkingLevel} className="truncate">
                            {t(`common.${thinkingKeys[selection.thinkingLevel]}`)}
                        </ThinkingLevelLabel>
                    </span>
                </SelectTrigger>
                <SelectContent className="w-40">
                    {availableThinkingLevels.map((level) => (
                        <SelectItem key={level} value={level}>
                            <ThinkingLevelLabel level={level}>{t(`common.${thinkingKeys[level]}`)}</ThinkingLevelLabel>
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        )
    ) : undefined;
    return (
        <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-3 pt-2">
            <div ref={inputContainer}>
                <PromptInput
                    aria-label="消息"
                    placeholder="输入消息"
                    minRows={1.5}
                    className="rounded-[18px] border-[#dadce0] bg-white p-2.5 shadow-[0_1px_2px_rgba(60,64,67,0.08),0_1px_3px_rgba(60,64,67,0.06)] focus-within:border-[#dadce0] [&_textarea]:px-2 [&_textarea]:pt-1.5 [&_textarea]:text-sm [&_textarea]:leading-6 [&_textarea]:placeholder:text-[#70757a]"
                    value={draft}
                    onValueChange={setDraft}
                    loading={allowWhileBusy ? busy && !draft.trim() : busy}
                    disabled={inputDisabled}
                    models={modelOptions}
                    model={selection?.modelId}
                    onModelChange={(modelId) => {
                        const choice = modelChooser?.choices.find((item) => item.modelId === modelId);
                        const thinkingLevel = choice?.thinkingLevels?.includes(selection?.thinkingLevel ?? 'high')
                            ? (selection?.thinkingLevel ?? 'high')
                            : (choice?.thinkingLevel ?? choice?.thinkingLevels?.[0] ?? selection?.thinkingLevel ?? 'high');
                        changeSelection({ modelId, thinkingLevel });
                    }}
                    leadingAction={thinkingControl}
                    onSubmit={submit}
                    onStop={onStop}
                    resumeAction={
                        showResume
                            ? {
                                  label: t('chat.resume'),
                                  title: t(onResume ? 'chat.resume' : 'chat.resumeUnavailable'),
                                  onClick:
                                      onResume &&
                                      (() =>
                                          void runAction(async () => {
                                              await selectionWrite.current;
                                              await onResume(selection);
                                          })),
                              }
                            : undefined
                    }
                />
                <div className="mt-1.5 flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 px-2">
                    <ChatUsageSummary usage={usage} />
                    {usage && contextLimit !== undefined && Number.isFinite(contextLimit) && contextLimit > 0 ? (
                        <>
                            <span aria-hidden="true" className="h-3 w-px bg-border" />
                            <ChatContextMeter usage={usage} limit={contextLimit} />
                        </>
                    ) : (
                        <>
                            <span aria-hidden="true" className="h-3 w-px bg-border" />
                            <ChatContextPlaceholder />
                        </>
                    )}
                </div>
                {modelLoaded && isDesktop && !modelChooser?.choices.length ? (
                    <p className="mt-2 text-center text-sm text-muted-foreground" role="status">
                        {t('chat.modelRequired')}
                    </p>
                ) : null}
            </div>
        </div>
    );
}
