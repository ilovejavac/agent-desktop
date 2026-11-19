// beUI registry · registry:components/motion/availability-scheduler/icon-button.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { SPRING_PRESS } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

export function IconButton({
    onClick,
    label,
    disabled,
    expanded,
    reduce,
    children,
    className,
    // Rest props let a wrapping Tooltip inject its hover/focus handlers.
    ...rest
}: {
    onClick: () => void;
    label: string;
    disabled?: boolean;
    expanded?: boolean;
    reduce: boolean;
    children: ReactNode;
    className?: string;
    [key: string]: unknown;
}) {
    return (
        <motion.button
            {...rest}
            type="button"
            aria-label={label}
            aria-expanded={expanded}
            onClick={onClick}
            disabled={disabled}
            whileTap={reduce || disabled ? undefined : { scale: 0.86 }}
            transition={SPRING_PRESS}
            className={cn(
                'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
                className,
            )}>
            {children}
        </motion.button>
    );
}
