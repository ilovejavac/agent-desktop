import { BrainCircuit, Circle, Database } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModelChooser, ModelSelection, ThinkingLevel } from '~/service/model/model.model.ts';
import { desktop, isDesktop } from '@/shared/lib/ipc.ts';
import { ContextMeter } from '@/shared/ui/agents/context-meter.tsx';
import { PromptInput, type PromptInputProps } from '@/shared/ui/agents/prompt-input.tsx';
import { ThinkingLevelLabel, thinkingLevelSliderClass } from '@/shared/ui/agents/thinking-level-label.tsx';
import {
    AttachmentUpload,
    type AttachmentUploadHandle,
    type AttachmentUploadItem,
} from '@/shared/ui/motion/attachment-upload.tsx';
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from '@/shared/ui/motion/popover-morph.tsx';
import { InlineSlider } from '@/shared/ui/motion/range-slider-inline.tsx';
import type { ChatAttachmentInput, ChatRuntimeInputMode } from '~/service/chat/chatRuntime.events.ts';
import { resolveChatAttachment } from '../model/attachment.ts';
import { chatDraftText, type ChatDraft, type ChatPrompt } from '../model/draft.ts';
import type { ChatUsage } from '../model/types.ts';
import { ChatDraftEditor } from './chat-draft-editor.tsx';
import { readChatDraft } from './chat-draft-dom.ts';

type ChatInputProps = Pick<PromptInputProps, 'disabled' | 'onStop'> & {
    sessionId?: string;
    focusRequest?: string;
    busy?: boolean;
    allowWhileBusy?: boolean;
    contextWindow?: number;
    usage?: ChatUsage;
    onSend: (
        prompt: ChatPrompt,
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
    sessionId,
    focusRequest,
    busy = false,
    allowWhileBusy = false,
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
    const [draft, setDraft] = useState<ChatDraft>([]);
    const draftText = chatDraftText(draft);
    const [modelChooser, setModelChooser] = useState<ModelChooser>();
    const [selection, setSelection] = useState<ModelSelection>();
    const [modelLoaded, setModelLoaded] = useState(!isDesktop);
    const [submitting, setSubmitting] = useState(false);
    const inputContainer = useRef<HTMLDivElement>(null);
    const editor = useRef<HTMLDivElement>(null);
    const focusedRequest = useRef<string>(undefined);
    const pending = useRef(false);
    const mounted = useRef(false);
    const selectionWrite = useRef<Promise<void>>(Promise.resolve());
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;
    const reportCatalogError = useCallback((error: unknown) => onErrorRef.current?.(error), []);
    const attachmentRef = useRef<AttachmentUploadHandle>(null);
    const [attachmentItems, setAttachmentItems] = useState<AttachmentUploadItem[]>([]);
    const attachmentItemsRef = useRef<AttachmentUploadItem[]>([]);
    const updateAttachments = useCallback((items: AttachmentUploadItem[]) => {
        attachmentItemsRef.current = items;
        setAttachmentItems(items);
    }, []);
    const clearAttachments = useCallback(() => {
        attachmentRef.current?.clear();
        attachmentItemsRef.current = [];
        setAttachmentItems([]);
    }, []);
    const modelUnavailable = isDesktop && (!modelLoaded || !modelChooser?.choices.length);
    const inputDisabled = Boolean(disabled || submitting || modelUnavailable || (busy && !allowWhileBusy));

    useLayoutEffect(() => {
        if (!focusRequest || focusedRequest.current === focusRequest || inputDisabled) return;
        const control = editor.current ?? inputContainer.current?.querySelector('textarea');
        if (!control) return;
        control.focus({ preventScroll: true });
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

    const runAction = async <Result,>(action: () => Promise<Result>, lockComposer = true) => {
        if (pending.current) return;
        pending.current = true;
        if (lockComposer) setSubmitting(true);
        onError?.();
        try {
            return await action();
        } catch (error) {
            if (mounted.current) onError?.(error);
        } finally {
            pending.current = false;
            if (lockComposer && mounted.current) setSubmitting(false);
        }
    };

    const resolveAttachment = useCallback(
        (item: AttachmentUploadItem): Promise<ChatAttachmentInput> =>
            resolveChatAttachment(item, {
                getPathForFile: (file) => window.waliIpc?.getPathForFile?.(file),
                save: (input) => desktop.attachment.save(input),
            }),
        [],
    );

    const submit = (submittedDraft: ChatDraft) => {
        if (inputDisabled) return;
        const hasText = chatDraftText(submittedDraft).trim().length > 0;
        const items = attachmentItemsRef.current;
        if (!hasText && items.length === 0) return;
        return runAction(async () => {
            await selectionWrite.current;
            if (!mounted.current) return;
            let attachments: ChatAttachmentInput[];
            try {
                attachments = await Promise.all(items.map(resolveAttachment));
            } catch (error) {
                onErrorRef.current?.(error);
                return;
            }
            if (!mounted.current) return;
            const accepted = await onSend(
                { draft: submittedDraft, attachments },
                busy && allowWhileBusy ? 'steer' : 'followup',
                selection,
            );
            if (accepted !== false && mounted.current) {
                editor.current?.replaceChildren();
                setDraft([]);
                clearAttachments();
            }
        });
    };

    const selectedChoice = modelChooser?.choices.find((choice) => choice.modelId === selection?.modelId);
    const contextLimit = selectedChoice?.contextWindow ?? contextWindow;
    const modelOptions = modelChooser?.choices.map((choice) => ({ value: choice.modelId, label: choice.name }));
    const availableThinkingLevels = selectedChoice?.thinkingLevels?.length ? selectedChoice.thinkingLevels : thinkingLevels;
    const selectedThinkingIndex = selection ? Math.max(0, availableThinkingLevels.indexOf(selection.thinkingLevel)) : 0;
    const thinkingControl = modelChooser && selection ? (
        availableThinkingLevels.length === 1 ? (
            <span
                aria-label={`${t('chat.thinkingSelector')}: ${t(`common.${thinkingKeys[availableThinkingLevels[0]]}`)}`}
                className="inline-flex h-8 w-[66px] shrink-0 items-center gap-1 rounded-xl px-2 text-xs text-muted-foreground">
                <BrainCircuit aria-hidden="true" className="size-3.5 shrink-0" />
                <ThinkingLevelLabel level={availableThinkingLevels[0]}>
                    {t(`common.${thinkingKeys[availableThinkingLevels[0]]}`)}
                </ThinkingLevelLabel>
            </span>
        ) : (
            <MorphPopover className="shrink-0">
                <MorphPopoverTrigger>
                    <button
                        type="button"
                        data-slot="thinking-selector"
                        disabled={disabled || busy}
                        aria-label={`${t('chat.thinkingSelector')}: ${t(`common.${thinkingKeys[selection.thinkingLevel]}`)}`}
                        className="flex h-8 w-[66px] shrink-0 items-center gap-1 rounded-xl border-0 bg-transparent px-2 py-0 text-xs outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50">
                        <BrainCircuit aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                        <ThinkingLevelLabel level={selection.thinkingLevel} className="truncate">
                            {t(`common.${thinkingKeys[selection.thinkingLevel]}`)}
                        </ThinkingLevelLabel>
                    </button>
                </MorphPopoverTrigger>
                <MorphPopoverContent
                    animation="pop"
                    side="top"
                    align="start"
                    sideOffset={8}
                    radius={16}
                    className="w-[264px] p-2">
                    <InlineSlider
                        label=""
                        value={selectedThinkingIndex}
                        min={0}
                        max={availableThinkingLevels.length - 1}
                        step={1}
                        initialWidth={246}
                        disabled={disabled || busy}
                        aria-label={t('chat.thinkingSelector')}
                        format={() => ''}
                        formatValueText={(index) => {
                            const level = availableThinkingLevels[index];
                            return level ? t(`common.${thinkingKeys[level]}`) : '';
                        }}
                        className={`thinking-inline-slider bg-[#e9e8e9] dark:bg-[#3f3f43] ${thinkingLevelSliderClass(selection.thinkingLevel)}`}
                        onValueChange={(index) => {
                            const level = availableThinkingLevels[index];
                            if (level && level !== selection.thinkingLevel) {
                                changeSelection({ ...selection, thinkingLevel: level });
                            }
                        }}
                    />
                </MorphPopoverContent>
            </MorphPopover>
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
                    value={draftText}
                    onValueChange={(value) => setDraft(value ? [value] : [])}
                    editor={isDesktop ? (
                        <ChatDraftEditor
                            editor={editor}
                            value={draft}
                            onChange={setDraft}
                            onSubmit={submit}
                            disabled={inputDisabled}
                            sessionId={sessionId}
                            onFiles={(files) => attachmentRef.current?.addFiles(files)}
                            onError={reportCatalogError}
                            executeCommand={(id) =>
                                runAction(async () => {
                                    await selectionWrite.current;
                                    if (!mounted.current) return false;
                                    await desktop.actions.execute(id, { sessionId, selection });
                                    return true;
                                }, false)
                            }
                            onCatalogError={reportCatalogError}
                        />
                    ) : undefined}
                    attachmentPreview={
                        <AttachmentUpload
                            ref={attachmentRef}
                            variant="inline"
                            value={attachmentItems}
                            onValueChange={updateAttachments}
                            disabled={inputDisabled}
                            className="mb-1.5"
                        />
                    }
                    onAttach={() => attachmentRef.current?.open()}
                    attachLabel={t('chat.addAttachment')}
                    hasAttachments={attachmentItems.length > 0}
                    onDropFiles={(files) => attachmentRef.current?.addFiles(files)}
                    loading={allowWhileBusy ? busy && !draftText.trim() && attachmentItems.length === 0 : busy}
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
                    onSubmit={() => submit(editor.current ? readChatDraft(editor.current) : draft)}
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
