// beUI registry · message-scroller · https://beui.dev/r/message-scroller.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import type { TFunction } from 'i18next';
import { useReducedMotion } from 'motion/react';
import { type ComponentPropsWithRef, type Ref, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PreviewRail, type PreviewRailItem } from '@/shared/ui/motion/preview-rail.tsx';
import { cn } from '@/lib/utils.ts';

const PREVIEW_TITLE_LENGTH = 56;
const PREVIEW_DESCRIPTION_LENGTH = 88;

function truncateMessageText(text: string, limit: number) {
    if (text.length <= limit) return text;
    const excerpt = text.slice(0, limit);
    const boundary = excerpt.lastIndexOf(' ');
    return `${excerpt.slice(0, boundary > limit * 0.65 ? boundary : limit).trim()}…`;
}

function getMessageText(message: HTMLElement) {
    const surface =
        message.querySelector<HTMLElement>('[data-slot="message-bubble-content"]') ??
        message.querySelector<HTMLElement>('[data-slot="message-content"]') ??
        message;
    return (surface.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function getMessagePreview(message: HTMLElement, assistantResponse: HTMLElement | undefined, t: TFunction) {
    const text = getMessageText(message);
    if (message.dataset.navigationLabel !== undefined) {
        return {
            label: truncateMessageText(message.dataset.navigationLabel || t('beui.messageScroller.message'), PREVIEW_TITLE_LENGTH),
            description: message.dataset.navigationDescription
                ? truncateMessageText(message.dataset.navigationDescription, PREVIEW_DESCRIPTION_LENGTH)
                : undefined,
        };
    }
    if (!text) {
        return { label: t('beui.messageScroller.message'), description: undefined };
    }

    if (text.length <= PREVIEW_TITLE_LENGTH) {
        const responseText = assistantResponse ? getMessageText(assistantResponse) : '';
        return {
            label: text,
            description: responseText ? truncateMessageText(responseText, PREVIEW_DESCRIPTION_LENGTH) : undefined,
        };
    }

    const titleExcerpt = text.slice(0, PREVIEW_TITLE_LENGTH);
    const titleBoundary = titleExcerpt.lastIndexOf(' ');
    const titleEnd = titleBoundary > PREVIEW_TITLE_LENGTH * 0.65 ? titleBoundary : PREVIEW_TITLE_LENGTH;
    const label = `${text.slice(0, titleEnd).trim()}…`;
    const responseText = assistantResponse ? getMessageText(assistantResponse) : text.slice(titleEnd).trim();
    return {
        label,
        description: responseText ? truncateMessageText(responseText, PREVIEW_DESCRIPTION_LENGTH) : undefined,
    };
}

export interface MessageScrollerProps extends ComponentPropsWithRef<'div'> {
    /** Keep streamed output pinned while the reader remains near the end. */
    followOutput?: boolean;
    /** Distance from the end that still counts as following the output. */
    followThreshold?: number;
    /** Smoothly follow growing content. */
    smooth?: boolean;
    /** Reports when the reader leaves or returns to the live edge. */
    onFollowChange?: (following: boolean) => void;
    /** Accessible label for the scrollable transcript. */
    label?: string;
    /** Marks the transcript as waiting for more streamed content. */
    busy?: boolean;
    /** Adds a compact rail for navigating between rendered Message rows. */
    navigation?: 'rail';
    /** Select whole exchanges instead of individual Message rows when supplied. */
    navigationSelector?: string;
    /** Align exchange navigation with the question at the start of the target. */
    navigationAlign?: 'center' | 'start';
    /** Side of the message navigation rail and its preview. */
    railSide?: 'left' | 'right';
    /** Accessible label for the optional message navigation rail. */
    navigationLabel?: string;
    viewportClassName?: string;
    contentClassName?: string;
    railClassName?: string;
    viewportRef?: Ref<HTMLElement>;
    viewportProps?: Omit<ComponentPropsWithRef<'section'>, 'children' | 'className' | 'ref'>;
    contentProps?: Omit<ComponentPropsWithRef<'div'>, 'children' | 'className' | 'ref'>;
}

export function MessageScroller({
    followOutput = true,
    followThreshold = 56,
    smooth = true,
    onFollowChange,
    label,
    busy,
    navigation,
    navigationSelector = '[data-slot="message"]',
    navigationAlign = 'center',
    railSide = 'right',
    navigationLabel,
    viewportClassName,
    contentClassName,
    railClassName,
    viewportRef: externalViewportRef,
    viewportProps,
    contentProps,
    className,
    children,
    ...props
}: MessageScrollerProps) {
    const { t } = useTranslation();
    const reduce = useReducedMotion() ?? false;
    const resolvedLabel = label ?? t('beui.messageScroller.conversation');
    const resolvedNavigationLabel = navigationLabel ?? t('beui.messageScroller.navigation');
    const viewportRef = useRef<HTMLElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const followingRef = useRef(followOutput);
    const programmaticScrollRef = useRef(false);
    const scrollTimerRef = useRef<number | undefined>(undefined);
    const frameRef = useRef<number | undefined>(undefined);
    const railFrameRef = useRef<number | undefined>(undefined);
    const railIdRef = useRef(new WeakMap<HTMLElement, string>());
    const railIdCounterRef = useRef(0);
    const railTargetsRef = useRef(new Map<string, HTMLElement>());
    const [railItems, setRailItems] = useState<PreviewRailItem[]>([]);
    const [activeRailId, setActiveRailId] = useState('');
    const hasRailItems = railItems.length > 0;
    const {
        onScroll: onViewportScroll,
        onWheel: onViewportWheel,
        onTouchStart: onViewportTouchStart,
        onKeyDown: onViewportKeyDown,
        ...restViewportProps
    } = viewportProps ?? {};

    const setViewportRef = useCallback(
        (node: HTMLElement | null) => {
            viewportRef.current = node;
            if (typeof externalViewportRef === 'function') {
                externalViewportRef(node);
            } else if (externalViewportRef) {
                externalViewportRef.current = node;
            }
        },
        [externalViewportRef],
    );

    const setFollowing = useCallback(
        (next: boolean) => {
            if (followingRef.current === next) return;
            followingRef.current = next;
            onFollowChange?.(next);
        },
        [onFollowChange],
    );

    const updateActiveRailItem = useCallback(() => {
        if (navigation !== 'rail') return;
        const viewport = viewportRef.current;
        const targets = [...railTargetsRef.current.entries()];
        if (!viewport || targets.length === 0) return;

        const viewportRect = viewport.getBoundingClientRect();
        if (viewport.scrollTop <= followThreshold) {
            const firstId = targets[0]?.[0] ?? '';
            setActiveRailId((current) => (current === firstId ? current : firstId));
            return;
        }

        const distanceFromEnd = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
        if (distanceFromEnd <= followThreshold) {
            const lastId = targets.at(-1)?.[0] ?? '';
            setActiveRailId((current) => (current === lastId ? current : lastId));
            return;
        }

        const viewportCenter = viewportRect.top + viewportRect.height / 2;
        let nearestId = targets[0]?.[0] ?? '';
        let nearestDistance = Number.POSITIVE_INFINITY;

        for (const [id, element] of targets) {
            const rect = element.getBoundingClientRect();
            const distance =
                viewportCenter < rect.top ? rect.top - viewportCenter : viewportCenter > rect.bottom ? viewportCenter - rect.bottom : 0;
            if (distance < nearestDistance) {
                nearestDistance = distance;
                nearestId = id;
            }
        }

        setActiveRailId((current) => (current === nearestId ? current : nearestId));
    }, [followThreshold, navigation]);

    const syncRailItems = useCallback(() => {
        if (navigation !== 'rail') return;
        const content = contentRef.current;
        const viewport = viewportRef.current;
        if (!content || !viewport) return;

        const messages = Array.from(content.querySelectorAll<HTMLElement>(navigationSelector));
        const targets = new Map<string, HTMLElement>();
        const nextItems = messages.map((message, index) => {
            let id = railIdRef.current.get(message);
            if (!id) {
                railIdCounterRef.current += 1;
                id = `message-rail-${railIdCounterRef.current}`;
                railIdRef.current.set(message, id);
            }
            targets.set(id, message);
            const sender = message.dataset.from ?? 'conversation';
            const assistantResponse =
                sender === 'user' ? messages.slice(index + 1).find((candidate) => candidate.dataset.from === 'assistant') : undefined;
            const preview = getMessagePreview(message, assistantResponse, t);

            return {
                id,
                label: preview.label,
                description: preview.description,
                ariaLabel: t('beui.messageScroller.goTo', {
                    index: index + 1,
                    total: messages.length,
                }),
            };
        });

        railTargetsRef.current = targets;
        setRailItems((current) => {
            const unchanged =
                current.length === nextItems.length &&
                current.every(
                    (item, index) =>
                        item.id === nextItems[index]?.id &&
                        item.label === nextItems[index]?.label &&
                        item.description === nextItems[index]?.description &&
                        item.ariaLabel === nextItems[index]?.ariaLabel,
                );
            return unchanged ? current : nextItems;
        });
    }, [navigation, navigationSelector, t]);

    const scheduleRailSync = useCallback(() => {
        if (navigation !== 'rail') return;
        if (railFrameRef.current) cancelAnimationFrame(railFrameRef.current);
        railFrameRef.current = requestAnimationFrame(() => {
            syncRailItems();
            updateActiveRailItem();
        });
    }, [navigation, syncRailItems, updateActiveRailItem]);

    const scrollToEnd = useCallback((behavior: ScrollBehavior) => {
        const viewport = viewportRef.current;
        if (!viewport) return;

        programmaticScrollRef.current = true;
        if (typeof viewport.scrollTo === 'function') {
            viewport.scrollTo({ top: viewport.scrollHeight, behavior });
        } else {
            viewport.scrollTop = viewport.scrollHeight;
        }
        if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = window.setTimeout(
            () => {
                programmaticScrollRef.current = false;
            },
            behavior === 'smooth' ? 320 : 0,
        );
    }, []);

    const handleScroll = useCallback(() => {
        const viewport = viewportRef.current;
        if (!viewport || programmaticScrollRef.current) return;

        const distance = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
        setFollowing(distance <= followThreshold);
        updateActiveRailItem();
    }, [followThreshold, setFollowing, updateActiveRailItem]);

    const leaveLiveEdge = useCallback(() => {
        programmaticScrollRef.current = false;
    }, []);

    useLayoutEffect(() => {
        followingRef.current = followOutput;
        if (!followOutput) return;

        frameRef.current = requestAnimationFrame(() => scrollToEnd('auto'));
        return () => {
            if (frameRef.current) cancelAnimationFrame(frameRef.current);
        };
    }, [followOutput, scrollToEnd]);

    useEffect(() => {
        const content = contentRef.current;
        if (!content || typeof ResizeObserver === 'undefined') return;

        const observer = new ResizeObserver(() => {
            scheduleRailSync();
            if (!followOutput || !followingRef.current) return;
            scrollToEnd(reduce || !smooth ? 'auto' : 'smooth');
        });
        observer.observe(content);

        return () => observer.disconnect();
    }, [followOutput, reduce, scheduleRailSync, scrollToEnd, smooth]);

    useEffect(() => {
        if (navigation !== 'rail') {
            railTargetsRef.current.clear();
            setRailItems([]);
            return;
        }

        const content = contentRef.current;
        const viewport = viewportRef.current;
        if (!content || !viewport) return;

        scheduleRailSync();
        const mutationObserver = typeof MutationObserver === 'undefined' ? null : new MutationObserver(scheduleRailSync);
        mutationObserver?.observe(content, {
            childList: true,
            characterData: true,
            subtree: true,
        });

        const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleRailSync);
        resizeObserver?.observe(content);
        resizeObserver?.observe(viewport);

        return () => {
            mutationObserver?.disconnect();
            resizeObserver?.disconnect();
        };
    }, [navigation, scheduleRailSync]);

    useEffect(
        () => () => {
            if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
            if (frameRef.current) cancelAnimationFrame(frameRef.current);
            if (railFrameRef.current) cancelAnimationFrame(railFrameRef.current);
        },
        [],
    );

    const scrollToRailItem = useCallback(
        (item: PreviewRailItem) => {
            const viewport = viewportRef.current;
            const target = railTargetsRef.current.get(item.id);
            if (!viewport || !target) return;

            const lastItem = railItems.at(-1)?.id === item.id;
            setActiveRailId(item.id);
            if (lastItem && navigationAlign === 'center') {
                setFollowing(true);
                scrollToEnd(reduce || !smooth ? 'auto' : 'smooth');
                return;
            }

            setFollowing(false);
            programmaticScrollRef.current = true;
            const viewportRect = viewport.getBoundingClientRect();
            const targetRect = target.getBoundingClientRect();
            const top =
                viewport.scrollTop +
                targetRect.top -
                viewportRect.top -
                (navigationAlign === 'start' ? 0 : (viewport.clientHeight - targetRect.height) / 2);
            const behavior = reduce || !smooth ? 'auto' : 'smooth';

            if (typeof viewport.scrollTo === 'function') {
                viewport.scrollTo({ top, behavior });
            } else {
                viewport.scrollTop = top;
            }
            if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
            scrollTimerRef.current = window.setTimeout(
                () => {
                    programmaticScrollRef.current = false;
                },
                behavior === 'smooth' ? 320 : 0,
            );
        },
        [navigationAlign, railItems, reduce, scrollToEnd, setFollowing, smooth],
    );

    const viewport = (
        <section
            ref={setViewportRef}
            aria-label={resolvedLabel}
            {...restViewportProps}
            onScroll={(event) => {
                handleScroll();
                onViewportScroll?.(event);
            }}
            onWheel={(event) => {
                leaveLiveEdge();
                onViewportWheel?.(event);
            }}
            onTouchStart={(event) => {
                leaveLiveEdge();
                onViewportTouchStart?.(event);
            }}
            onKeyDown={(event) => {
                if (['ArrowUp', 'PageUp', 'Home'].includes(event.key)) {
                    leaveLiveEdge();
                }
                onViewportKeyDown?.(event);
            }}
            className={cn(
                'h-full overflow-y-auto overscroll-contain outline-none [overflow-anchor:none] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                navigation === 'rail'
                    ? '[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
                    : '[scrollbar-gutter:stable]',
                viewportClassName,
                navigation === 'rail' && hasRailItems && (railSide === 'left' ? 'pl-10' : 'pr-10'),
            )}>
            <div
                ref={contentRef}
                role="log"
                aria-live="polite"
                aria-relevant="additions text"
                aria-busy={busy}
                className={contentClassName}
                {...contentProps}>
                {children}
            </div>
        </section>
    );

    return (
        <div data-slot="message-scroller" className={cn('min-h-0', className)} {...props}>
            {navigation === 'rail' ? (
                <PreviewRail
                    items={railItems}
                    label={resolvedNavigationLabel}
                    activeId={activeRailId}
                    onItemSelect={scrollToRailItem}
                    previewSide={railSide === 'left' ? 'after' : 'before'}
                    highlightActive
                    itemSize={14}
                    className="h-full min-h-0 overflow-hidden"
                    previewContainerClassName={railSide === 'left' ? 'left-8 right-3' : 'right-8 left-3'}
                    previewClassName="mr-1 w-64 max-w-full [&_[data-slot=preview-rail-card]]:h-20 [&_[data-slot=preview-rail-card]]:overflow-hidden [&_[data-slot=preview-rail-card]]:p-3 [&_[data-slot=preview-rail-title]]:line-clamp-1 [&_[data-slot=preview-rail-title]]:text-xs [&_[data-slot=preview-rail-title]]:leading-4 [&_[data-slot=preview-rail-description]]:line-clamp-2 [&_[data-slot=preview-rail-description]]:text-xs [&_[data-slot=preview-rail-description]]:leading-4"
                    railClassName={cn(
                        'absolute inset-y-3 right-1 w-7 content-center py-1 [&_[data-slot=preview-rail-item]]:w-7 [&_[data-slot=preview-rail-item]]:justify-end [&_[data-slot=preview-rail-tick]]:h-px [&_[data-slot=preview-rail-tick]]:w-4 [&_[data-slot=preview-rail-tick]]:origin-right',
                        railSide === 'left' &&
                            'left-1 right-auto [&_[data-slot=preview-rail-item]]:justify-start [&_[data-slot=preview-rail-tick]]:origin-left',
                        hasRailItems ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
                        railClassName,
                    )}>
                    {viewport}
                </PreviewRail>
            ) : (
                viewport
            )}
        </div>
    );
}
