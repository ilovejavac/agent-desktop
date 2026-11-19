// beUI registry · registry:components/agents/agent-activity/index.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import type { TFunction } from 'i18next';
import { ChevronDown } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ThinkingShimmer } from '@/shared/ui/agents/loading-states/thinking-shimmer.tsx';
import { AgentDisclosure } from '@/shared/ui/agents/agent-disclosure.tsx';
import { EASE_OUT, SPRING_LAYOUT, SPRING_SWAP } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';
import { ActivityRow } from '@/shared/ui/agents/agent-activity/activity-row.tsx';
import type {
    AgentActivityContentType,
    AgentActivityItem,
    AgentActivityProps
} from '@/shared/ui/agents/agent-activity/types.ts';

export type {
    AgentActivityContentType,
    AgentActivityItem,
    AgentActivityProps,
    AgentActivitySearch,
    AgentActivityStatus,
    AgentActivityStep,
    AgentActivityText,
    AgentActivityTool,
    AgentActivityTrace,
    AgentSearchResult,
    AgentStepStatus,
    AgentTraceKind,
} from '@/shared/ui/agents/agent-activity/types.ts';

function formatDuration(duration: number) {
    const seconds = Math.max(0, Math.round(duration));
    if (seconds < 60) return `${seconds}s`;

    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return remainder === 0 ? `${minutes}m` : `${minutes}m ${remainder}s`;
}

function useControllableOpen({
    open,
    defaultOpen,
    onOpenChange,
}: {
    open?: boolean;
    defaultOpen: boolean;
    onOpenChange?: (open: boolean) => void;
}) {
    const [internalOpen, setInternalOpen] = useState(defaultOpen);
    const controlled = open !== undefined;
    const currentOpen = open ?? internalOpen;

    const setOpen = useCallback(
        (next: boolean) => {
            if (!controlled) setInternalOpen(next);
            onOpenChange?.(next);
        },
        [controlled, onOpenChange],
    );

    return [currentOpen, setOpen] as const;
}

function getContentType(items: AgentActivityItem[]): AgentActivityContentType {
    const first = items[0]?.type;
    return first && items.every((item) => item.type === first) ? first : 'mixed';
}

function getActiveLabel(type: AgentActivityContentType, t: TFunction) {
    if (type === 'search') return t('beui.agentActivity.active.search');
    if (type === 'tool') return t('beui.agentActivity.active.tool');
    if (type === 'trace') return t('beui.agentActivity.active.trace');
    if (type === 'mixed') return t('beui.agentActivity.active.mixed');
    return t('beui.agentActivity.active.thinking');
}

function getSummary(type: AgentActivityContentType, items: AgentActivityItem[], duration: number, t: TFunction): ReactNode {
    if (type === 'step' || type === 'text') {
        return t('beui.agentActivity.summary.thoughtFor', {
            duration: formatDuration(duration),
        });
    }
    if (type === 'search') return t('beui.agentActivity.summary.searched');
    if (type === 'tool') {
        return t('beui.agentActivity.summary.ranTools', { count: items.length });
    }
    if (type === 'trace') {
        const messages = items.filter((item) => item.type === 'trace' && (item.kind === 'thinking' || item.kind === 'message')).length;
        const tools = items.length - messages;
        return t('beui.agentActivity.summary.trace', { tools, messages });
    }
    return t('beui.agentActivity.summary.completed', { count: items.length });
}

export function AgentActivity({
    items,
    contentType: initialContentType,
    status = 'working',
    duration = 0,
    open,
    defaultOpen = false,
    onOpenChange,
    collapseOnComplete = true,
    animateHeight = false,
    activeLabel,
    summary,
    renderWorkingStatus,
    renderCompletedStatus,
    maxHeight = 208,
    className,
    contentClassName,
}: AgentActivityProps) {
    const { t } = useTranslation();
    const reduce = useReducedMotion() ?? false;
    const baseId = useId();
    const triggerId = `${baseId}-trigger`;
    const contentId = `${baseId}-content`;
    const contentRef = useRef<HTMLDivElement>(null);
    const viewportRef = useRef<HTMLDivElement>(null);
    const previousStatus = useRef(status);
    const [contentHeight, setContentHeight] = useState(0);
    const [currentOpen, setOpen] = useControllableOpen({
        open,
        defaultOpen,
        onOpenChange,
    });
    const working = status === 'working';
    const expanded = open === undefined ? working || currentOpen : currentOpen;
    const contentType = items.length ? getContentType(items) : (initialContentType ?? 'mixed');
    const cappedHeight = Math.min(contentHeight, Math.max(0, maxHeight));
    const viewportHeight = working && !animateHeight ? Math.max(0, maxHeight) : cappedHeight;
    const capped = contentHeight > maxHeight;
    const streamOffset = working ? Math.min(0, viewportHeight - contentHeight) : 0;

    useLayoutEffect(() => {
        const node = contentRef.current;
        if (!node) return;

        const measure = () => setContentHeight(node.offsetHeight);
        measure();

        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        // Controlled disclosures own their completion timing in the caller.
        if (open === undefined && previousStatus.current === 'working' && status === 'complete') {
            setOpen(!collapseOnComplete);
        }
        previousStatus.current = status;
    }, [collapseOnComplete, open, setOpen, status]);

    const toggle = () => {
        const next = !currentOpen;
        setOpen(next);
        if (next) requestAnimationFrame(() => viewportRef.current?.scrollTo({ top: 0 }));
    };

    const liveLabel = activeLabel ?? getActiveLabel(contentType, t);
    const completedSummary = summary ?? getSummary(contentType, items, duration, t);
    const maskImage = capped
        ? working
            ? 'linear-gradient(to bottom, transparent, black 12px)'
            : 'linear-gradient(to bottom, transparent, black 12px, black calc(100% - 12px), transparent)'
        : undefined;

    return (
        <div
            data-state={working ? 'working' : expanded ? 'open' : 'closed'}
            data-content={contentType}
            aria-busy={working}
            className={cn('w-full text-sm', className)}>
            {working && open === undefined ? (
                <div id={triggerId} role="status" className="flex h-7 min-w-0 items-center text-muted-foreground">
                    {renderWorkingStatus ? (
                        renderWorkingStatus({ label: liveLabel, duration })
                    ) : (
                        <ThinkingShimmer>{liveLabel}</ThinkingShimmer>
                    )}
                </div>
            ) : (
                <button
                    id={triggerId}
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={contentId}
                    onClick={toggle}
                    className="group flex h-7 min-w-0 items-center gap-1.5 rounded-md text-left font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
                    <span className="truncate">
                        {working ? (
                            renderWorkingStatus ? renderWorkingStatus({ label: liveLabel, duration }) : <ThinkingShimmer>{liveLabel}</ThinkingShimmer>
                        ) : renderCompletedStatus ? renderCompletedStatus({ summary: completedSummary, duration }) : completedSummary}
                    </span>
                    <motion.span
                        aria-hidden="true"
                        animate={{ rotate: expanded ? 180 : 0 }}
                        transition={reduce ? { duration: 0 } : SPRING_SWAP}
                        className="inline-flex shrink-0 text-muted-foreground/70 group-hover:text-foreground">
                        <ChevronDown className="size-3.5" />
                    </motion.span>
                </button>
            )}

            <AgentDisclosure
                id={contentId}
                role="region"
                aria-labelledby={triggerId}
                open={expanded}
                openHeight={viewportHeight}
                animateHeight={animateHeight}>
                <div
                    ref={viewportRef}
                    className={cn('scrollbar-hide pr-1', capped && expanded && !working ? 'overflow-y-auto' : 'overflow-y-hidden')}
                    style={{ height: viewportHeight, maskImage, WebkitMaskImage: maskImage }}>
                    <motion.div
                        ref={contentRef}
                        role="list"
                        initial={false}
                        animate={{ y: streamOffset }}
                        transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                        className={cn('space-y-0.5 py-2', contentClassName)}>
                        <AnimatePresence mode="popLayout">
                            {items.map((item) => (
                                <motion.div
                                    layout="position"
                                    key={item.id}
                                    role="listitem"
                                    initial={reduce ? { opacity: 1 } : { opacity: 0, y: 6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={reduce ? { opacity: 0 } : { opacity: 0, y: -3 }}
                                    transition={
                                        reduce
                                            ? { duration: 0 }
                                            : {
                                                  opacity: { duration: 0.18, ease: EASE_OUT },
                                                  y: SPRING_LAYOUT,
                                                  layout: SPRING_LAYOUT,
                                              }
                                    }>
                                    <ActivityRow item={item} />
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </motion.div>
                </div>
            </AgentDisclosure>
        </div>
    );
}
