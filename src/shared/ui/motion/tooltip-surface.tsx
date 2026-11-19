// beUI registry · registry:components/motion/tooltip-surface.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { motion, useReducedMotion } from 'motion/react';
import type { ComponentProps, ReactNode, Ref } from 'react';
import { EASE_OUT } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

/** Presentation only: the unanimated parent owns measurement and positioning. */
export function TooltipSurface({
    children,
    className,
    ref,
    ready = true,
    style,
    ...props
}: Omit<ComponentProps<typeof motion.span>, 'children'> & {
    children?: ReactNode;
    /** Start the entrance only after the positioning layer has been measured. */
    ready?: boolean;
    ref?: Ref<HTMLSpanElement>;
}) {
    const reduce = useReducedMotion();
    const closed = { opacity: 0, scale: reduce ? 1 : 0.94 };
    return (
        <motion.span
            ref={ref}
            role="tooltip"
            initial={closed}
            animate={{
                ...(ready ? { opacity: 1, scale: 1 } : closed),
                transition: { duration: 0.18, ease: EASE_OUT },
            }}
            exit={{ ...closed, transition: { duration: 0.12, ease: EASE_OUT } }}
            style={{ transformOrigin: 'var(--tooltip-origin, center)', ...style }}
            className={cn(
                'block whitespace-nowrap rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground shadow-lg',
                className,
            )}
            {...props}>
            {children}
        </motion.span>
    );
}
