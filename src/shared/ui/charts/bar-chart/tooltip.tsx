// beUI registry · registry:components/charts/bar-chart/tooltip.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ReactNode } from 'react';
import { Tooltip } from '@/shared/ui/motion/tooltip.tsx';
import { cn } from '@/lib/utils.ts';
import { XYTooltipContent, type XYTooltipRow } from '@/shared/ui/charts/xy/tooltip-content.tsx';
import { useBarChart } from '@/shared/ui/charts/bar-chart/context.tsx';

export interface BarChartTooltipData {
    category: string;
    index: number;
    rows: XYTooltipRow[];
    total: number;
}

export interface BarChartTooltipProps {
    children?: ReactNode | ((data: BarChartTooltipData) => ReactNode);
    className?: string;
    side?: 'top' | 'right' | 'bottom' | 'left';
}

/**
 * Follows the pointer like the other beUI charts' readouts. Keyboard
 * inspection, which has no pointer, anchors at the end of the category's
 * longest bar instead.
 */
export function BarChartTooltip({ children, className, side = 'top' }: BarChartTooltipProps) {
    const {
        categories,
        visibleRows,
        order,
        totals,
        domain,
        layout,
        orientation,
        activeIndex,
        open,
        setOpen,
        plotRef,
        tooltipId,
        formatValue,
        xy,
    } = useBarChart();
    const category = categories[activeIndex];
    const rows: XYTooltipRow[] = visibleRows.map((row) => ({
        id: row.id,
        name: row.name,
        color: row.color,
        value: row.values[activeIndex] ?? null,
    }));
    const total = totals[activeIndex] ?? 0;
    const reach = layout === 'stacked' ? total : Math.max(0, ...rows.map((row) => row.value ?? 0));
    const along = Math.min(1, reach / (domain.max || 1));
    const across = (Math.max(order.indexOf(activeIndex), 0) + 0.5) / Math.max(categories.length, 1);
    return (
        <Tooltip
            id={tooltipId}
            anchorRef={plotRef}
            followCursor
            anchorPoint={orientation === 'vertical' ? { x: across, y: 1 - along } : { x: along, y: across }}
            open={open && category !== undefined}
            onOpenChange={setOpen}
            side={side}
            className={cn('max-w-64', className)}
            content={
                category === undefined
                    ? null
                    : typeof children === 'function'
                      ? children({ category, index: activeIndex, rows, total })
                      : (children ?? (
                            <XYTooltipContent
                                title={category}
                                rows={rows}
                                formatValue={formatValue}
                                total={layout === 'stacked' && rows.length > 1 ? total : undefined}
                                compact
                                t={xy}
                            />
                        ))
            }
        />
    );
}
