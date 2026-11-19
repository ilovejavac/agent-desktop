// beUI registry · donut-chart · https://beui.dev/r/donut-chart.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import { DonutChartCenter } from '@/shared/ui/charts/donut-chart/center.tsx';
import { type DonutChartProps, DonutContext, useDonutModel } from '@/shared/ui/charts/donut-chart/context.tsx';
import { DonutChartLegend } from '@/shared/ui/charts/donut-chart/legend.tsx';
import { DonutChartPlot } from '@/shared/ui/charts/donut-chart/plot.tsx';

/**
 * A ring of rounded segments with a linked center readout and legend.
 *
 * ```tsx
 * <DonutChart segments={segments} formatValue={usd}>
 *   <DonutChartPlot>
 *     <DonutChartCenter totalLabel="Monthly revenue" />
 *   </DonutChartPlot>
 *   <DonutChartLegend />
 * </DonutChart>
 * ```
 */
export function DonutChart({ className, children, ...props }: DonutChartProps) {
    const model = useDonutModel(props);
    return (
        <DonutContext.Provider value={model}>
            <div className={cn('w-full', className)}>
                {children ?? (
                    <div className="grid items-center gap-6 sm:grid-cols-[minmax(0,16rem)_1fr]">
                        <DonutChartPlot>
                            <DonutChartCenter />
                        </DonutChartPlot>
                        <DonutChartLegend />
                    </div>
                )}
            </div>
        </DonutContext.Provider>
    );
}

export { DonutChartCenter, type DonutChartCenterProps } from '@/shared/ui/charts/donut-chart/center.tsx';
export {
    type DonutChartMessages,
    type DonutChartProps,
    donutChartMessages,
    useDonutChart,
} from '@/shared/ui/charts/donut-chart/context.tsx';
export { DonutChartLegend, type DonutChartLegendProps } from '@/shared/ui/charts/donut-chart/legend.tsx';
export type { DonutSegment, PlacedSegment as DonutPlacedSegment } from '@/shared/ui/charts/donut-chart/model.ts';
export { DonutChartPlot, type DonutChartPlotProps } from '@/shared/ui/charts/donut-chart/plot.tsx';
