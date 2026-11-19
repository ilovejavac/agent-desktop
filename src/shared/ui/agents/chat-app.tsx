// beUI registry · chat-app · https://beui.dev/r/chat-app.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { useEffect, useRef } from 'react';
import {
    AnimatedSidebarProvider,
    type AnimatedSidebarProviderProps,
    useAnimatedSidebar
} from '@/shared/ui/motion/animated-sidebar.tsx';
import { cn } from '@/lib/utils.ts';

/**
 * Shell width below which a docked sidebar leaves too little room for the
 * conversation: the default sidebar is 17rem, so under 600px the conversation
 * pane is left with barely 330px — narrower than a phone.
 *
 * Deliberately not AnimatedSidebar's own 767px mobile query: that one asks
 * whether the *viewport* is a phone (and swaps the sidebar for an off-canvas
 * sheet), this one asks whether the *shell's own box* — which may be a column,
 * a split view or a panel inside a much wider page — still fits both panes.
 */
const MIN_DOCKED_WIDTH = 600;

export interface ChatAppProps extends AnimatedSidebarProviderProps {
    /** Docked sidebar width as a CSS length. Default `17rem`. */
    sidebarWidth?: string;
    /**
     * Shell width in px under which the sidebar folds off-canvas. Ignored while
     * `open` is controlled — the consumer owns the state then.
     */
    collapseSidebarBelow?: number;
}

/**
 * Folds the sidebar away while the shell is too narrow to carry both panes,
 * and brings it back when it isn't. Only crossings are acted on, so a manual
 * toggle at either size stays put until the shell actually changes shape.
 *
 * Mount is not a crossing in the opening direction: a shell that merely has
 * room says nothing about whether the caller wanted the sidebar open, so the
 * first measurement leaves `defaultOpen` alone. Too narrow at mount *is* the
 * fold condition itself, so that half applies immediately.
 */
function ShellFit({ minWidth }: { minWidth: number }) {
    const { open, setOpen } = useAnimatedSidebar();
    const markerRef = useRef<HTMLDivElement>(null);
    const narrowRef = useRef<boolean | null>(null);
    const openRef = useRef(open);
    openRef.current = open;

    useEffect(() => {
        const shell = markerRef.current?.parentElement;
        if (!shell) return;
        const observer = new ResizeObserver(([entry]) => {
            const narrow = entry.contentRect.width < minWidth;
            if (narrowRef.current === narrow) return;
            const first = narrowRef.current === null;
            narrowRef.current = narrow;
            if (first && !narrow) return;
            const wanted = !narrow;
            // Already where the shell wants it — saying so again would only be an
            // onOpenChange the caller never asked for.
            if (openRef.current === wanted) return;
            setOpen(wanted);
        });
        observer.observe(shell);
        return () => observer.disconnect();
    }, [minWidth, setOpen]);

    return <div ref={markerRef} className="hidden" />;
}

export function ChatApp({
    children,
    className,
    sidebarWidth = '17rem',
    collapseSidebarBelow = MIN_DOCKED_WIDTH,
    style,
    ...props
}: ChatAppProps) {
    return (
        <AnimatedSidebarProvider
            {...props}
            style={{ ...style, '--sidebar-width': sidebarWidth }}
            className={cn('min-h-0 w-full overflow-hidden rounded-2xl border border-border bg-background', className)}>
            {/* A controlled `open` is the consumer's to change; fitting the shell
          would fire an onOpenChange they never asked for. */}
            {props.open === undefined ? <ShellFit minWidth={collapseSidebarBelow} /> : null}
            {children}
        </AnimatedSidebarProvider>
    );
}
