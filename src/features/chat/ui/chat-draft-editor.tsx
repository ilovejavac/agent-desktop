import { ChevronsDownUp } from 'lucide-react';
import { type FormEvent, type KeyboardEvent, type RefObject, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDismiss } from '@/lib/hooks/use-dismiss.ts';
import { useRowCursor } from '@/lib/hooks/use-row-cursor.ts';
import { desktop } from '@/shared/lib/ipc.ts';
import type { ChatDraft } from '../model/draft.ts';
import { INLINE_LIMIT_BYTES } from '../model/input-attachment.ts';
import { cloneDraftSkillChip, moveCaretAfterInsertedSkill, readChatDraft, selectAdjacentSkill, selectDraftRange, slashTrigger, slashTriggerRange } from './chat-draft-dom.ts';
import { ChatSkillChip } from './chat-skill-chip.tsx';

type Catalog = Awaited<ReturnType<typeof desktop.actions.list>>;
type Command = Catalog[number]['commands'][number];

type Props = {
    editor: RefObject<HTMLDivElement | null>;
    value: ChatDraft;
    onChange: (draft: ChatDraft) => void;
    onSubmit: (draft: ChatDraft) => void;
    disabled: boolean;
    sessionId?: string;
    executeCommand: (id: string) => Promise<boolean | undefined>;
    onCatalogError: (error: unknown) => void;
    /** 拖放或粘贴进来的文件进入输入框共用的附件队列。 */
    onFiles?: (files: File[]) => void;
    onError?: (error?: unknown) => void;
};

function dataTransferFiles(data: DataTransfer): File[] {
    const files: File[] = [];
    if (data.files && data.files.length > 0) {
        files.push(...Array.from(data.files));
    } else if (data.items) {
        for (const item of Array.from(data.items)) {
            if (item.kind !== 'file') continue;
            const file = item.getAsFile();
            if (file) files.push(file);
        }
    }
    return files;
}

function pastedTextReference(path: string): string {
    return `Read the file at ${path} before continuing.`;
}

export function ChatDraftEditor({ editor, value, onChange, onSubmit, disabled, sessionId, executeCommand, onCatalogError, onFiles, onError }: Props) {
    const { t, i18n } = useTranslation();
    const locale = i18n.resolvedLanguage;
    const id = useId();
    const scope = useRef<HTMLDivElement>(null);
    const skillChipTemplate = useRef<HTMLSpanElement>(null);
    const composing = useRef(false);
    const executing = useRef(false);
    const [isComposing, setIsComposing] = useState(false);
    const [trigger, setTrigger] = useState<ReturnType<typeof slashTrigger>>();
    const [catalog, setCatalog] = useState<Catalog>();
    const open = !!trigger && !disabled;
    const query = trigger?.query.toLowerCase() ?? '';
    const groups = (catalog ?? []).map(({ id, label, commands }) => ({
        id,
        label,
        rows: commands.filter(({ name }) => name.toLowerCase().includes(query)),
    })).filter(({ rows }) => rows.length > 0);
    const enabledRows = groups.flatMap(({ rows }) => rows).filter((row) => !row.disabled);
    const { activeIndex, moveActive, moveTo } = useRowCursor(enabledRows, query);
    const active = enabledRows[activeIndex];
    const optionId = (row: Command) => `${id}-${row.id}`;

    const close = useCallback(() => {
        setTrigger(undefined);
        setCatalog(undefined);
        moveTo(null);
    }, [moveTo]);
    const syncDraft = useCallback((element: HTMLElement) => onChange(readChatDraft(element)), [onChange]);
    useDismiss(open, close, scope, { escape: false });

    useEffect(() => {
        const element = editor.current;
        if (!element) return;
        const preventCompositionBreak = (event: InputEvent) => {
            if ((composing.current || event.isComposing) && (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak')) {
                event.preventDefault();
            }
        };
        const startComposition = () => {
            composing.current = true;
            setIsComposing(true);
            close();
        };
        const endComposition = () => {
            composing.current = false;
            setIsComposing(false);
            syncDraft(element);
            const next = slashTrigger(element);
            if (next) setTrigger(next);
        };
        element.addEventListener('beforeinput', preventCompositionBreak);
        element.addEventListener('compositionstart', startComposition);
        element.addEventListener('compositionend', endComposition);
        return () => {
            element.removeEventListener('beforeinput', preventCompositionBreak);
            element.removeEventListener('compositionstart', startComposition);
            element.removeEventListener('compositionend', endComposition);
        };
    }, [close, editor, syncDraft]);

    useEffect(() => {
        if (!open) return;
        let current = true;
        void desktop.actions.list(sessionId, locale).then(
            (next) => { if (current) setCatalog(next); },
            (error) => { if (current) onCatalogError(error); },
        );
        return () => { current = false; };
    }, [open, sessionId, locale, onCatalogError]);

    useEffect(() => {
        if (!open || !trigger) return;
        const checkSelection = () => {
            const live = editor.current && slashTrigger(editor.current);
            if (!live || live.node !== trigger.node || live.start !== trigger.start || live.end !== trigger.end) close();
        };
        document.addEventListener('selectionchange', checkSelection);
        return () => document.removeEventListener('selectionchange', checkSelection);
    }, [close, editor, open, trigger]);

    useLayoutEffect(() => {
        if (open && active) document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
    }, [open, id, active?.id]);

    const onInput = (event: FormEvent<HTMLDivElement>) => {
        if (composing.current) return;
        syncDraft(event.currentTarget);
        const inputEvent = event.nativeEvent as InputEvent;
        const typedSlash = inputEvent.inputType === 'insertText' && inputEvent.data === '/';
        const next = slashTrigger(event.currentTarget);
        if (next && (typedSlash || (trigger?.node === next.node && trigger.start === next.start))) setTrigger(next);
        else close();
    };

    const choose = async (row: Command) => {
        const element = editor.current;
        const template = skillChipTemplate.current;
        if (!element || !template || row.disabled || !open || composing.current || executing.current) return;
        const live = slashTrigger(element);
        if (!live || live.node !== trigger.node || live.start !== trigger.start || live.end !== trigger.end) return;
        const range = slashTriggerRange(live);
        const text = range.toString();
        close();
        if ('executeId' in row) {
            executing.current = true;
            try {
                if (!(await executeCommand(row.executeId))) return;
            } finally {
                executing.current = false;
            }
        }
        if (!element.isConnected || composing.current || !element.contains(range.commonAncestorContainer) || range.toString() !== text) return;
        const selection = document.getSelection();
        const caret = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : undefined;
        const replaceAtCaret = caret?.collapsed && caret.compareBoundaryPoints(Range.END_TO_END, range) === 0;
        selectDraftRange(range);
        if ('insert' in row) {
            document.execCommand('insertHTML', false, cloneDraftSkillChip(template, row.insert).outerHTML);
            moveCaretAfterInsertedSkill(element);
        } else {
            document.execCommand('delete');
        }
        if (caret && !replaceAtCaret) selectDraftRange(caret);
        syncDraft(element);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (open && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
        } else if (open && !event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            moveActive(event.key === 'ArrowDown' ? 1 : -1);
        } else if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (open) {
                if (!event.repeat && active) void choose(active);
            } else if (!event.repeat && !executing.current) {
                onSubmit(readChatDraft(event.currentTarget));
            }
        } else if ((event.key === 'Backspace' || event.key === 'Delete') && selectAdjacentSkill(event.currentTarget, event.key === 'Backspace')) {
            event.preventDefault();
            document.execCommand('delete');
            syncDraft(event.currentTarget);
        }
    };

    return (
        <div ref={scope}>
            <div hidden><ChatSkillChip ref={skillChipTemplate} name="" /></div>
            {open && (
                <div
                    id={id}
                    data-slot="chat-command-menu"
                    role="listbox"
                    aria-label={t('chat.commands.label')}
                    className="absolute inset-x-0 bottom-full z-30 mb-1 max-h-[min(17rem,45vh)] overflow-y-auto overscroll-contain rounded-xl border border-border/80 bg-background p-1 shadow-md">
                    {groups.map(({ id, label, rows }) => (
                        <div key={id} aria-label={label} role="group">
                            <div aria-hidden="true" className="px-2 pb-0.5 pt-1.5 text-[11px] font-medium text-muted-foreground">{label}</div>
                            {rows.map((row) => (
                                <button
                                    key={row.id}
                                    id={optionId(row)}
                                    type="button"
                                    role="option"
                                    aria-selected={active?.id === row.id}
                                    disabled={row.disabled}
                                    tabIndex={-1}
                                    onMouseDown={(event) => event.preventDefault()}
                                    onMouseMove={() => { if (!row.disabled) moveTo(row.id); }}
                                    onClick={() => void choose(row)}
                                    className="flex h-7 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-xs text-foreground aria-selected:bg-muted disabled:opacity-45">
                                    {row.icon === 'skill' ? (
                                        <span aria-hidden="true" className="i-hugeicons-package shrink-0 text-sm" />
                                    ) : (
                                        <ChevronsDownUp aria-hidden="true" className="size-3.5 shrink-0" />
                                    )}
                                    <span className="shrink-0 max-w-[50%] truncate">{row.name}</span>
                                    <span className="min-w-0 truncate text-muted-foreground" title={row.description}>{row.description}</span>
                                </button>
                            ))}
                        </div>
                    ))}
                    {!groups.length && (
                        <div role="status" className="px-2 py-1.5 text-xs text-muted-foreground">
                            {t(catalog ? 'chat.commands.empty' : 'common.loading')}
                        </div>
                    )}
                </div>
            )}
            <div className="relative">
                {!value.length && !isComposing && (
                    <span data-slot="chat-draft-placeholder" aria-hidden="true" className="pointer-events-none absolute left-2 top-1.5 text-sm leading-6 text-[#70757a]">
                        输入消息
                    </span>
                )}
                <div
                    ref={editor}
                    data-slot="chat-draft-editor"
                    role="textbox"
                    aria-label="消息"
                    aria-multiline="true"
                    aria-disabled={disabled}
                    aria-autocomplete="list"
                    aria-haspopup="listbox"
                    aria-controls={open ? id : undefined}
                    aria-activedescendant={open && active ? optionId(active) : undefined}
                    contentEditable={!disabled}
                    suppressContentEditableWarning
                    tabIndex={disabled ? -1 : 0}
                    onInput={onInput}
                    onKeyDown={onKeyDown}
                    onBlur={close}
                    onPaste={(event) => {
                        event.preventDefault();
                        if (disabled) return;
                        const files = dataTransferFiles(event.clipboardData);
                        if (files.length > 0) {
                            onFiles?.(files);
                            return;
                        }
                        const text = event.clipboardData.getData('text/plain');
                        if (!text) return;
                        if (new TextEncoder().encode(text).byteLength <= INLINE_LIMIT_BYTES) {
                            document.execCommand('insertText', false, text);
                            return;
                        }
                        const element = event.currentTarget;
                        const selection = document.getSelection();
                        const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
                        void desktop.textFile
                            .write(text)
                            .then((path) => {
                                if (!element.isConnected || disabled) return;
                                element.focus();
                                if (range) {
                                    const restored = document.getSelection();
                                    restored?.removeAllRanges();
                                    restored?.addRange(range);
                                }
                                document.execCommand('insertText', false, pastedTextReference(path));
                                syncDraft(element);
                            })
                            .catch((error) => {
                                if (element.isConnected) {
                                    element.focus();
                                    document.execCommand('insertText', false, text);
                                    syncDraft(element);
                                }
                                onError?.(error);
                            });
                    }}
                    onDragOver={(event) => {
                        if (disabled) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'copy';
                    }}
                    onDrop={(event) => {
                        event.preventDefault();
                        if (disabled) return;
                        const files = dataTransferFiles(event.dataTransfer);
                        if (files.length > 0) {
                            event.stopPropagation();
                            onFiles?.(files);
                        }
                    }}
                    className="scrollbar-hide block min-h-9 max-h-48 w-full overflow-y-auto whitespace-pre-wrap break-words bg-transparent px-2 pt-1.5 text-sm leading-6 text-foreground outline-none"
                />
            </div>
        </div>
    );
}
