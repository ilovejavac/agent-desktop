// beUI registry · dock · https://beui.dev/r/dock.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { motion, useReducedMotion } from 'motion/react';
import { createContext, type ReactNode, useContext, useId, useMemo } from 'react';
import { SPRING_LAYOUT } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

type DockContextValue = {
    size: number;
    pillLayoutId: string;
};

const DockContext = createContext<DockContextValue | null>(null);

export interface DockProps {
    children: ReactNode;
    className?: string;
    /** Size of each item in px. */
    size?: number;
}

export function Dock({ children, size = 44, className }: DockProps) {
    const pillLayoutId = useId();
    const ctx = useMemo<DockContextValue>(() => ({ size, pillLayoutId }), [size, pillLayoutId]);

    return (
        <DockContext.Provider value={ctx}>
            <div
                className={cn(
                    'inline-flex h-auto items-end gap-1.5 rounded-2xl border border-border bg-card/80 px-2 py-1 shadow-2xl backdrop-blur-xl',
                    className,
                )}>
                {children}
            </div>
        </DockContext.Provider>
    );
}

export interface DockItemProps {
    children: ReactNode;
    className?: string;
    /** When set, the item renders as a <button>. Omit when children carry their own link or button. */
    onClick?: () => void;
    active?: boolean;
    'aria-label'?: string;
}

export function DockItem({ children, className, onClick, active, ...rest }: DockItemProps) {
    const dock = useContext(DockContext);
    const reduce = useReducedMotion();
    const size = dock?.size ?? 44;
    const pillLayoutId = dock?.pillLayoutId ?? 'dock-pill';

    const pill = active ? (
        <motion.span
            layoutId={pillLayoutId}
            transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
            className="absolute inset-0.5 -z-10 rounded-xl bg-muted/60"
        />
    ) : null;
    const sharedStyle = { width: size, height: size };
    const sharedClass = cn('relative flex shrink-0 items-center justify-center rounded-full text-foreground', className);

    if (onClick) {
        return (
            <button
                type="button"
                onClick={onClick}
                aria-label={rest['aria-label']}
                aria-pressed={active}
                style={sharedStyle}
                className={cn(
                    sharedClass,
                    'cursor-pointer border-0 bg-transparent p-0 outline-none',
                    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                )}>
                {pill}
                {children}
            </button>
        );
    }

    // Children carry their own link or button (and its accessible name).
    return (
        <div style={sharedStyle} className={sharedClass}>
            {pill}
            {children}
        </div>
    );
}

export function DockSeparator({ className }: { className?: string }) {
    return <span aria-hidden className={cn('mx-1 h-6 w-px self-center bg-border', className)} />;
}
