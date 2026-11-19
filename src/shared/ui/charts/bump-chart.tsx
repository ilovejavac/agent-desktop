// beUI registry · bump-chart · https://beui.dev/r/bump-chart.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import { BumpChartContext, type BumpChartProps, useBumpChartModel } from '@/shared/ui/charts/bump-chart/context.tsx';
import { BumpChartLegend } from '@/shared/ui/charts/bump-chart/legend.tsx';
import { BumpChartPlot } from '@/shared/ui/charts/bump-chart/plot.tsx';

/** Compose the plot and legend, or supply children for your own arrangement. */
export function BumpChart({ children, className, ...props }: BumpChartProps) {
    const model = useBumpChartModel(props);
    return (
        <BumpChartContext.Provider value={model}>
            <section aria-label={model.label} className={cn('w-full space-y-5', className)}>
                {children === undefined ? (
                    <>
                        <BumpChartPlot />
                        <BumpChartLegend />
                    </>
                ) : (
                    children
                )}
            </section>
        </BumpChartContext.Provider>
    );
}

export type { BumpChartProps } from '@/shared/ui/charts/bump-chart/context.tsx';
export { useBumpChart } from '@/shared/ui/charts/bump-chart/context.tsx';
export { BumpChartLegend } from '@/shared/ui/charts/bump-chart/legend.tsx';
export { type BumpChartMessages, bumpChartMessages } from '@/shared/ui/charts/bump-chart/messages.ts';
export { BumpChartPlot } from '@/shared/ui/charts/bump-chart/plot.tsx';
export type BumpChartSeries = import('@/shared/ui/charts/bump-chart/model.ts').BumpSeries;
