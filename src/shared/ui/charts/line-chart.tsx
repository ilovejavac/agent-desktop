// beUI registry · line-chart · https://beui.dev/r/line-chart.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import { LineChartContext, type LineChartProps, useLineChartModel } from '@/shared/ui/charts/line-chart/context.tsx';
import { LineChartLegend } from '@/shared/ui/charts/line-chart/legend.tsx';
import { LineChartPlot } from '@/shared/ui/charts/line-chart/plot.tsx';
import { LineChartTooltip } from '@/shared/ui/charts/line-chart/tooltip.tsx';
import { XYDataTable } from '@/shared/ui/charts/xy/data-table.tsx';

/** Compose Plot, Tooltip and Legend, or omit children for the complete chart. */
export function LineChart({
    series,
    categories,
    variant,
    curve,
    domain,
    activeId,
    defaultActiveId,
    onActiveChange,
    hiddenSeries,
    defaultHiddenSeries,
    onHiddenSeriesChange,
    formatValue,
    formatTick,
    label,
    status,
    loadingLabel,
    labels,
    children,
    className,
    ...props
}: LineChartProps) {
    const model = useLineChartModel({
        series,
        categories,
        variant,
        curve,
        domain,
        activeId,
        defaultActiveId,
        onActiveChange,
        hiddenSeries,
        defaultHiddenSeries,
        onHiddenSeriesChange,
        formatValue,
        formatTick,
        label,
        status,
        loadingLabel,
        labels,
    });
    return (
        <LineChartContext.Provider value={model}>
            <section
                aria-label={model.label}
                aria-busy={model.loading || undefined}
                {...props}
                data-slot="line-chart"
                className={cn('w-full min-w-0 space-y-3', className)}>
                {children === undefined ? (
                    <>
                        <LineChartPlot />
                        <LineChartTooltip />
                        {model.rows.length > 1 ? <LineChartLegend /> : null}
                    </>
                ) : (
                    children
                )}
                {/* Placeholder or stale values are not data yet. */}
                {model.loading ? null : (
                    <XYDataTable
                        label={model.label}
                        rows={model.rows}
                        categories={model.categories}
                        formatValue={model.formatValue}
                        t={model.xy}
                    />
                )}
            </section>
        </LineChartContext.Provider>
    );
}

export type { LineChartMessages, LineChartProps } from '@/shared/ui/charts/line-chart/context.tsx';
export { lineChartMessages, useLineChart } from '@/shared/ui/charts/line-chart/context.tsx';
export type { LineChartLegendProps } from '@/shared/ui/charts/line-chart/legend.tsx';
export { LineChartLegend } from '@/shared/ui/charts/line-chart/legend.tsx';
export type { LineChartPlotProps } from '@/shared/ui/charts/line-chart/plot.tsx';
export { LineChartPlot } from '@/shared/ui/charts/line-chart/plot.tsx';
export type { LineChartTooltipData, LineChartTooltipProps } from '@/shared/ui/charts/line-chart/tooltip.tsx';
export { LineChartTooltip } from '@/shared/ui/charts/line-chart/tooltip.tsx';
export type { XYChartMessages } from '@/shared/ui/charts/xy/messages.ts';
export { xyChartMessages } from '@/shared/ui/charts/xy/messages.ts';
export type { XYSeries as LineChartSeries } from '@/shared/ui/charts/xy/model.ts';
export type { XYCurve as LineChartCurve } from '@/shared/ui/charts/xy/path.ts';
