// beUI registry · registry:components/charts/donut-chart/center.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
/* The value rolls digit by digit (up when it grows, down when it shrinks) in
 * a stable container, and the caption slides through a clipped line, so
 * moving between segments reads as one readout updating rather than a
 * replaced block. Reduced motion: both swap with a short fade. */

import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { DigitSwap } from '@/shared/ui/motion/digit-swap.tsx';
import { EASE_OUT } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';
import { useDonutChart } from '@/shared/ui/charts/donut-chart/context.tsx';
import type { PlacedSegment } from '@/shared/ui/charts/donut-chart/model.ts';

export type DonutChartCenterProps = {
    /**
     * Custom content for the hole. Receives the focused segment, or null when
     * nothing is focused, and the total. Defaults to a rolling value and caption.
     */
    children?: (segment: PlacedSegment | null, total: number) => ReactNode;
    /** Caption under the total when nothing is focused. */
    totalLabel?: ReactNode;
    className?: string;
};

export function DonutChartCenter({ children, totalLabel, className }: DonutChartCenterProps) {
    const { placed, active, total, formatValue, reduce, t } = useDonutChart();
    const segment = placed.find((item) => item.id === active) ?? null;
    const value = segment?.value ?? total;
    // Roll digits in the direction the value moved, adjusted during render so
    // the first frame of a change already rolls the right way.
    const [previous, setPrevious] = useState(value);
    const [direction, setDirection] = useState<'up' | 'down'>('up');
    if (value !== previous) {
        setPrevious(value);
        setDirection(value > previous ? 'up' : 'down');
    }

    if (children) {
        return (
            <div aria-live="polite" className={cn('relative max-w-[56%]', className)}>
                {children(segment, total)}
            </div>
        );
    }

    return (
        <div aria-live="polite" className={cn('relative max-w-[56%]', className)}>
            <p className="text-2xl font-medium tracking-tight tabular-nums">
                <DigitSwap value={formatValue(value)} direction={direction} />
            </p>
            <div className="relative mt-1 h-4 overflow-hidden">
                <AnimatePresence initial={false} mode="popLayout">
                    <motion.p
                        key={segment?.id ?? 'total'}
                        initial={reduce ? { opacity: 0 } : { opacity: 0, y: '100%' }}
                        animate={{ opacity: 1, y: '0%' }}
                        exit={reduce ? { opacity: 0 } : { opacity: 0, y: '-100%' }}
                        transition={{ duration: reduce ? 0.12 : 0.22, ease: EASE_OUT }}
                        className="flex items-center justify-center gap-1.5 whitespace-nowrap text-xs leading-4 text-muted-foreground">
                        {segment ? (
                            <>
                                <span
                                    aria-hidden="true"
                                    className="size-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: segment.color }}
                                />
                                <span className="truncate">
                                    {segment.name} · {(segment.share * 100).toFixed(1)}%
                                </span>
                            </>
                        ) : totalLabel === undefined ? (
                            t('total')
                        ) : (
                            totalLabel
                        )}
                    </motion.p>
                </AnimatePresence>
            </div>
        </div>
    );
}
