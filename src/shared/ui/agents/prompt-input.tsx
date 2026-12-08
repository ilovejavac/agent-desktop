// beUI registry · prompt-input · https://beui.dev/r/prompt-input.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { ArrowUp, Play, Plus, Square } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
    type FormEvent,
    type KeyboardEvent,
    type ReactNode,
    type TextareaHTMLAttributes,
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState
} from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/motion/button/index.tsx';
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from '@/shared/ui/motion/popover-morph.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/shared/ui/motion/select.tsx';
import { SPRING_SWAP } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

export interface PromptModel {
    value: string;
    label: ReactNode;
    icon?: ReactNode;
    disabled?: boolean;
}

export interface PromptAction {
    value: string;
    label: ReactNode;
    description?: ReactNode;
    icon?: ReactNode;
    disabled?: boolean;
}

export interface PromptInputProps extends Omit<
    TextareaHTMLAttributes<HTMLTextAreaElement>,
    'value' | 'defaultValue' | 'onChange' | 'onSubmit' | 'children'
> {
    value?: string;
    defaultValue?: string;
    onValueChange?: (value: string) => void;
    models?: PromptModel[];
    model?: string;
    defaultModel?: string;
    onModelChange?: (model: string) => void;
    actions?: PromptAction[];
    onAction?: (action: string) => void;
    onSubmit?: (value: string, model?: string) => void | Promise<void>;
    loading?: boolean;
    onStop?: () => void;
    resumeAction?: { label: string; onClick?: () => void; title?: string };
    minRows?: number;
    maxRows?: number;
    leadingAction?: ReactNode;
    editor?: ReactNode;
    /** 渲染在文本编辑区上方的附件预览区（位于输入框边框内）。 */
    attachmentPreview?: ReactNode;
    /** 左下角「+」按钮：直接打开多选文件窗口。 */
    onAttach?: () => void;
    attachLabel?: string;
    /** 附件队列非空时允许空正文提交。 */
    hasAttachments?: boolean;
    /** 拖放到整个输入框的文件。 */
    onDropFiles?: (files: File[]) => void;
    className?: string;
}

export function PromptInput({
    value,
    defaultValue = '',
    onValueChange,
    models = [],
    model,
    defaultModel,
    onModelChange,
    actions = [],
    onAction,
    onSubmit,
    loading = false,
    onStop,
    resumeAction,
    minRows = 2,
    maxRows = 8,
    leadingAction,
    editor,
    attachmentPreview,
    onAttach,
    attachLabel,
    hasAttachments = false,
    onDropFiles,
    className,
    disabled,
    placeholder,
    'aria-label': ariaLabel,
    onKeyDown,
    ...textareaProps
}: PromptInputProps) {
    const { t } = useTranslation();
    const reduce = useReducedMotion() ?? false;
    const resolvedPlaceholder = placeholder ?? t('beui.promptInput.placeholder');
    const resolvedAriaLabel = ariaLabel ?? t('beui.promptInput.ariaLabel');
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const measurementRef = useRef<HTMLDivElement>(null);
    const [internalValue, setInternalValue] = useState(defaultValue);
    const [internalModel, setInternalModel] = useState(defaultModel ?? models[0]?.value);
    const [actionsOpen, setActionsOpen] = useState(false);
    const currentValue = value ?? internalValue;
    const currentModelValue = model ?? internalModel;
    const currentModel = models.find((option) => option.value === currentModelValue);
    const hasText = Boolean(currentValue.trim());
    const canSubmit = (hasText || hasAttachments) && !disabled && !loading;
    const resume = hasText || hasAttachments ? undefined : resumeAction;
    const action = loading ? 'stop' : resume ? 'resume' : 'send';

    const resizeTextarea = useCallback(() => {
        const textarea = textareaRef.current;
        const measurement = measurementRef.current;
        if (!textarea || !measurement || textarea.value !== currentValue) return;

        const lineHeight = 24;
        const nextHeight = Math.min(Math.max(measurement.scrollHeight, minRows * lineHeight), maxRows * lineHeight);
        const height = `${nextHeight}px`;
        if (textarea.style.height !== height) textarea.style.height = height;
    }, [currentValue, maxRows, minRows]);

    useLayoutEffect(() => {
        resizeTextarea();
    }, [resizeTextarea]);

    useEffect(() => {
        const textarea = textareaRef.current;
        if (!textarea || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(resizeTextarea);
        observer.observe(textarea);
        return () => observer.disconnect();
    }, [resizeTextarea]);

    const setValue = (next: string) => {
        if (value === undefined) setInternalValue(next);
        onValueChange?.(next);
    };

    const setModel = (next: string) => {
        if (model === undefined) setInternalModel(next);
        onModelChange?.(next);
    };

    const submit = (event?: FormEvent) => {
        event?.preventDefault();
        const prompt = currentValue.trim();
        if ((!prompt && !hasAttachments) || disabled || loading) return;

        onSubmit?.(prompt, currentModelValue);
        if (value === undefined) setInternalValue('');
        textareaRef.current?.focus({ preventScroll: true });
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        onKeyDown?.(event);
        if (event.defaultPrevented || event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) {
            return;
        }
        event.preventDefault();
        submit();
    };

    return (
        <form
            onSubmit={submit}
            onDragOver={
                onDropFiles
                    ? (event) => {
                          if (disabled) return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = 'copy';
                      }
                    : undefined
            }
            onDrop={
                onDropFiles
                    ? (event) => {
                          if (disabled) return;
                          const files = Array.from(event.dataTransfer.files);
                          if (files.length === 0) return;
                          event.preventDefault();
                          onDropFiles(files);
                      }
                    : undefined
            }
            className={cn(
                'relative w-full rounded-2xl border border-border/80 bg-background p-2 transition-colors focus-within:border-foreground/25',
                disabled && 'opacity-60',
                className,
            )}>
            {attachmentPreview}
            {editor ?? (
                <>
                    <div
                        ref={measurementRef}
                        aria-hidden="true"
                        className="pointer-events-none invisible absolute inset-x-2 top-0 whitespace-pre-wrap px-2 text-sm leading-6 [overflow-wrap:break-word]">
                        {`${currentValue}\u200b`}
                    </div>
                    <textarea
                        ref={textareaRef}
                        value={currentValue}
                        disabled={disabled}
                        placeholder={resolvedPlaceholder}
                        aria-label={resolvedAriaLabel}
                        rows={minRows}
                        {...textareaProps}
                        onChange={(event) => setValue(event.target.value)}
                        onKeyDown={handleKeyDown}
                        className="scrollbar-hide block w-full resize-none overflow-y-auto bg-transparent px-2 pt-1.5 text-sm leading-6 text-foreground outline-none placeholder:text-muted-foreground/55"
                    />
                </>
            )}

            <div className="mt-1 flex min-h-8 items-center gap-1">
                {onAttach ? (
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={disabled || loading}
                        aria-label={attachLabel ?? '添加附件'}
                        onClick={onAttach}
                        className="size-8 rounded-full">
                        <Plus className="size-4" />
                    </Button>
                ) : null}
                {actions.length ? (
                    <MorphPopover open={actionsOpen} onOpenChange={setActionsOpen}>
                        <MorphPopoverTrigger>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={disabled || loading}
                                aria-label={t('beui.promptInput.addToPrompt')}
                                className="size-8 rounded-full">
                                <motion.span
                                    aria-hidden="true"
                                    animate={{ rotate: actionsOpen ? 45 : 0 }}
                                    transition={reduce ? { duration: 0 } : SPRING_SWAP}>
                                    <Plus className="size-4" />
                                </motion.span>
                            </Button>
                        </MorphPopoverTrigger>

                        <MorphPopoverContent side="top" align="start" sideOffset={8} radius={12} className="w-56 p-1.5">
                            {actions.map((action) => (
                                <button
                                    key={action.value}
                                    type="button"
                                    disabled={action.disabled}
                                    onClick={() => {
                                        onAction?.(action.value);
                                        setActionsOpen(false);
                                    }}
                                    className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-50">
                                    {action.icon ? (
                                        <span className="mt-0.5 grid size-5 shrink-0 place-items-center text-muted-foreground [&_svg]:size-4">
                                            {action.icon}
                                        </span>
                                    ) : null}
                                    <span className="min-w-0">
                                        <span className="block text-sm text-foreground">{action.label}</span>
                                        {action.description ? (
                                            <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
                                                {action.description}
                                            </span>
                                        ) : null}
                                    </span>
                                </button>
                            ))}
                        </MorphPopoverContent>
                    </MorphPopover>
                ) : null}
                {leadingAction}
                {models.length === 1 ? (
                    <span
                        className="flex h-8 max-w-52 min-w-0 items-center gap-1.5 rounded-xl px-2 text-xs text-muted-foreground">
                        {currentModel?.icon ? (
                            <span className="grid size-4 shrink-0 place-items-center [&_svg]:size-3.5">{currentModel.icon}</span>
                        ) : null}
                        <span className="truncate">{currentModel?.label ?? t('beui.promptInput.chooseModel')}</span>
                    </span>
                ) : models.length > 1 ? (
                    <Select value={currentModelValue} onValueChange={setModel} disabled={disabled || loading} animated="pop" className="min-w-0">
                        <SelectTrigger className="h-8 w-auto max-w-52 rounded-xl border-0 bg-transparent px-2 py-0 text-xs hover:bg-muted focus-visible:ring-2">
                            <span className="flex min-w-0 items-center gap-1.5">
                                {currentModel?.icon ? (
                                    <span className="grid size-4 shrink-0 place-items-center text-muted-foreground [&_svg]:size-3.5">
                                        {currentModel.icon}
                                    </span>
                                ) : null}
                                <span className="truncate text-muted-foreground">
                                    {currentModel?.label ?? t('beui.promptInput.chooseModel')}
                                </span>
                            </span>
                        </SelectTrigger>
                        <SelectContent className="right-auto w-52 shadow-none">
                            {models.map((option) => (
                                <SelectItem key={option.value} value={option.value} disabled={option.disabled} className="py-2">
                                    <span className="flex min-w-0 items-center gap-2">
                                        {option.icon ? (
                                            <span className="grid size-5 shrink-0 place-items-center text-muted-foreground [&_svg]:size-4">
                                                {option.icon}
                                            </span>
                                        ) : null}
                                        <span className="min-w-0 truncate text-sm text-foreground">{option.label}</span>
                                    </span>
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                ) : null}

                <Button
                    type={action === 'send' ? 'submit' : 'button'}
                    size="icon"
                    disabled={loading ? !onStop : resume ? disabled || !resume.onClick : !canSubmit}
                    aria-label={loading ? t('beui.promptInput.stop') : resume?.label ?? t('beui.promptInput.send')}
                    title={action === 'resume' ? resume?.title : undefined}
                    onClick={loading ? onStop : resume?.onClick}
                    className="ml-auto size-8 rounded-full">
                    <AnimatePresence initial={false} mode="popLayout">
                        <motion.span
                            key={action}
                            initial={reduce ? { opacity: 1 } : { opacity: 0, y: 3, scale: 0.8 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -3, scale: 0.8 }}
                            transition={reduce ? { duration: 0 } : SPRING_SWAP}
                            className="grid place-items-center">
                            {action === 'stop' ? <Square className="size-3 fill-current" /> : action === 'resume' ? <Play className="size-3.5 fill-current" /> : <ArrowUp className="size-4" />}
                        </motion.span>
                    </AnimatePresence>
                </Button>
            </div>
        </form>
    );
}
