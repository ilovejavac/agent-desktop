// beUI registry · bar-chart · https://beui.dev/r/bar-chart.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import { BarChartContext, type BarChartProps, useBarChartModel } from '@/shared/ui/charts/bar-chart/context.tsx';
import { BarChartLegend } from '@/shared/ui/charts/bar-chart/legend.tsx';
import { BarChartPlot } from '@/shared/ui/charts/bar-chart/plot.tsx';
import { BarChartTooltip } from '@/shared/ui/charts/bar-chart/tooltip.tsx';
import { XYDataTable } from '@/shared/ui/charts/xy/data-table.tsx';

/** Compose Plot, Tooltip and Legend, or omit children for the complete chart. */
export function BarChart({
    series,
    categories,
    layout,
    orientation,
    sort,
    max,
    activeId,
    defaultActiveId,
    onActiveChange,
    hiddenSeries,
    defaultHiddenSeries,
    onHiddenSeriesChange,
    formatValue,
    formatTick,
    label,
    labels,
    children,
    className,
    ...props
}: BarChartProps) {
    const model = useBarChartModel({
        series,
        categories,
        layout,
        orientation,
        sort,
        max,
        activeId,
        defaultActiveId,
        onActiveChange,
        hiddenSeries,
        defaultHiddenSeries,
        onHiddenSeriesChange,
        formatValue,
        formatTick,
        label,
        labels,
    });
    return (
        <BarChartContext.Provider value={model}>
            <section aria-label={model.label} {...props} data-slot="bar-chart" className={cn('w-full min-w-0 space-y-3', className)}>
                {children === undefined ? (
                    <>
                        <BarChartPlot />
                        <BarChartTooltip />
                        {model.rows.length > 1 ? <BarChartLegend /> : null}
                    </>
                ) : (
                    children
                )}
                <XYDataTable
                    label={model.label}
                    rows={model.rows}
                    categories={model.categories}
                    formatValue={model.formatValue}
                    t={model.xy}
                />
            </section>
        </BarChartContext.Provider>
    );
}

export type { BarChartMessages, BarChartProps } from '@/shared/ui/charts/bar-chart/context.tsx';
export { barChartMessages, useBarChart } from '@/shared/ui/charts/bar-chart/context.tsx';
export type { BarChartLegendProps } from '@/shared/ui/charts/bar-chart/legend.tsx';
export { BarChartLegend } from '@/shared/ui/charts/bar-chart/legend.tsx';
export type { BarChartPlotProps } from '@/shared/ui/charts/bar-chart/plot.tsx';
export { BarChartPlot } from '@/shared/ui/charts/bar-chart/plot.tsx';
export type { BarChartTooltipData, BarChartTooltipProps } from '@/shared/ui/charts/bar-chart/tooltip.tsx';
export { BarChartTooltip } from '@/shared/ui/charts/bar-chart/tooltip.tsx';
export type { XYChartMessages } from '@/shared/ui/charts/xy/messages.ts';
export { xyChartMessages } from '@/shared/ui/charts/xy/messages.ts';
export type { XYSeries as BarChartSeries } from '@/shared/ui/charts/xy/model.ts';
