// beUI registry · tool-approval · https://beui.dev/r/tool-approval.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import type { TFunction } from 'i18next';
import { Check, ChevronDown, CircleAlert, LoaderCircle, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AgentCode, type AgentCodeLanguage } from '@/shared/ui/agents/agent-code.tsx';
import { AgentDisclosure } from '@/shared/ui/agents/agent-disclosure.tsx';
import { EASE_OUT, SPRING_PRESS, SPRING_SWAP } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

export type ToolApprovalStatus = 'pending' | 'approving' | 'approved' | 'denied' | 'running' | 'complete' | 'error';

export interface ToolApprovalParameter {
    id: string;
    label: ReactNode;
    value: ReactNode;
}

export interface ToolApprovalCodeProps {
    code: string;
    language?: AgentCodeLanguage;
    className?: string;
}

export interface ToolApprovalProps {
    tool: ReactNode;
    title?: ReactNode;
    description?: ReactNode;
    parameters?: ToolApprovalParameter[];
    status?: ToolApprovalStatus;
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    onApprove?: () => void;
    onAlwaysAllow?: () => void;
    onDeny?: () => void;
    className?: string;
}

function getStatusCopy(status: ToolApprovalStatus, t: TFunction) {
    if (status === 'approving') return t('beui.toolApproval.status.approving');
    if (status === 'approved') return t('beui.toolApproval.status.approved');
    if (status === 'denied') return t('beui.toolApproval.status.denied');
    if (status === 'running') return t('beui.toolApproval.status.running');
    if (status === 'complete') return t('beui.toolApproval.status.complete');
    if (status === 'error') return t('beui.toolApproval.status.error');
    return t('beui.toolApproval.status.pending');
}

function getStatusBadgeClass(status: ToolApprovalStatus) {
    if (status === 'pending') {
        return 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400';
    }
    if (status === 'approving' || status === 'running') {
        return 'border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400';
    }
    if (status === 'approved' || status === 'complete') {
        return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400';
    }
    return 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400';
}

export function ToolApprovalCode({ code, language = 'bash', className }: ToolApprovalCodeProps) {
    return (
        <AgentCode
            code={code}
            language={language}
            className={cn(
                // Parameter values sit in a narrow grid column with nowhere to scroll
                // on touch, so they wrap instead of clipping (as ToolResultOutput does).
                'whitespace-pre-wrap break-words rounded-lg border border-border/50 bg-muted/30 px-2.5 py-2',
                className,
            )}
        />
    );
}

export function ToolApproval({
    tool,
    title,
    description,
    parameters = [],
    status = 'pending',
    open,
    defaultOpen = false,
    onOpenChange,
    onApprove,
    onAlwaysAllow,
    onDeny,
    className,
}: ToolApprovalProps) {
    const { t } = useTranslation();
    const reduce = useReducedMotion() ?? false;
    const baseId = useId();
    const resolvedTitle = title ?? t('beui.toolApproval.title');
    const detailsId = `${baseId}-details`;
    const previousStatus = useRef(status);
    const [internalOpen, setInternalOpen] = useState(defaultOpen);
    const currentOpen = open ?? internalOpen;
    const setOpen = useCallback(
        (next: boolean) => {
            if (open === undefined) setInternalOpen(next);
            onOpenChange?.(next);
        },
        [onOpenChange, open],
    );
    const busy = status === 'approving' || status === 'running';
    const pending = status === 'pending';
    const error = status === 'error';

    useEffect(() => {
        if (previousStatus.current === 'pending' && status !== 'pending') {
            setOpen(false);
        }
        previousStatus.current = status;
    }, [setOpen, status]);

    return (
        <div
            data-state={status}
            aria-busy={busy}
            className={cn('w-full overflow-hidden rounded-2xl border border-border/60 bg-muted/20 text-sm', className)}>
            <div className="flex items-start gap-3 p-4">
                <span
                    aria-hidden="true"
                    className={cn(
                        'mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl border border-border/60 bg-background text-muted-foreground',
                        error && 'text-destructive',
                    )}>
                    {busy ? (
                        <LoaderCircle className={cn('size-4', !reduce && 'animate-spin')} />
                    ) : error ? (
                        <CircleAlert className="size-4" />
                    ) : status === 'denied' ? (
                        <X className="size-4" />
                    ) : status === 'approved' || status === 'complete' ? (
                        <Check className="size-4" />
                    ) : (
                        <ShieldCheck className="size-4" />
                    )}
                </span>

                <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="min-w-0">
                            <div className="font-medium text-foreground">{resolvedTitle}</div>
                            <div className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{tool}</div>
                        </div>
                        <span
                            className={cn(
                                'shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                                getStatusBadgeClass(status),
                            )}>
                            {getStatusCopy(status, t)}
                        </span>
                    </div>
                    {description ? <p className="mt-2 leading-5 text-muted-foreground">{description}</p> : null}

                    {parameters.length ? (
                        <button
                            type="button"
                            aria-expanded={currentOpen}
                            aria-controls={detailsId}
                            onClick={() => setOpen(!currentOpen)}
                            className="mt-2 inline-flex items-center gap-1 rounded-md text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                            {t('beui.toolApproval.viewDetails')}
                            <motion.span
                                aria-hidden="true"
                                animate={{ rotate: currentOpen ? 180 : 0 }}
                                transition={reduce ? { duration: 0 } : SPRING_SWAP}>
                                <ChevronDown className="size-3.5" />
                            </motion.span>
                        </button>
                    ) : null}
                </div>
            </div>

            <AgentDisclosure id={detailsId} open={currentOpen}>
                <dl className="mx-4 mb-4 grid gap-2 rounded-xl border border-border/50 bg-background/70 p-3">
                    {parameters.map((parameter) => (
                        <div key={parameter.id} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-3 text-xs">
                            <dt className="text-muted-foreground">{parameter.label}</dt>
                            <dd className="min-w-0 break-words font-mono text-foreground/85">{parameter.value}</dd>
                        </div>
                    ))}
                </dl>
            </AgentDisclosure>

            <AnimatePresence initial={false}>
                {pending ? (
                    <motion.div
                        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: reduce ? 0.12 : 0.22, ease: EASE_OUT }}
                        className="flex flex-wrap items-center gap-2 border-t border-border/60 px-4 py-3">
                        <motion.button
                            type="button"
                            onClick={onApprove}
                            whileTap={reduce ? undefined : { scale: 0.97 }}
                            transition={SPRING_PRESS}
                            className="rounded-xl bg-foreground px-3 py-1.5 text-xs font-medium text-background outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                            {t('beui.toolApproval.allowOnce')}
                        </motion.button>
                        {onAlwaysAllow ? (
                            <motion.button
                                type="button"
                                onClick={onAlwaysAllow}
                                whileTap={reduce ? undefined : { scale: 0.97 }}
                                transition={SPRING_PRESS}
                                className="rounded-xl border border-border/60 bg-background px-3 py-1.5 text-xs font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                                {t('beui.toolApproval.alwaysAllow')}
                            </motion.button>
                        ) : null}
                        <button
                            type="button"
                            onClick={onDeny}
                            className="rounded-xl px-3 py-1.5 text-xs font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                            {t('beui.toolApproval.deny')}
                        </button>
                    </motion.div>
                ) : null}
            </AnimatePresence>
        </div>
    );
}
