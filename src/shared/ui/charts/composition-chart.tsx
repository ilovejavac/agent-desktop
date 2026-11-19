// beUI registry · composition-chart · https://beui.dev/r/composition-chart.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import {
    type CompositionChartProps,
    CompositionContext,
    useCompositionModel
} from '@/shared/ui/charts/composition-chart/context.tsx';
import { CompositionChartLegend } from '@/shared/ui/charts/composition-chart/legend.tsx';
import { CompositionChartPlot } from '@/shared/ui/charts/composition-chart/plot.tsx';

/** Normalized stacked shares. Zero-total or incomplete periods are shown as gaps. */
export function CompositionChart({ className, children, ...props }: CompositionChartProps) {
    const model = useCompositionModel(props);
    return (
        <CompositionContext.Provider value={model}>
            <section aria-label={model.label} className={cn('@container w-full space-y-4', className)}>
                {children === undefined ? (
                    <div className="grid gap-4">
                        <CompositionChartPlot />
                        <CompositionChartLegend />
                    </div>
                ) : (
                    children
                )}
            </section>
        </CompositionContext.Provider>
    );
}

export type { CompositionChartProps } from '@/shared/ui/charts/composition-chart/context.tsx';
export { useCompositionChart } from '@/shared/ui/charts/composition-chart/context.tsx';
export { CompositionChartLegend } from '@/shared/ui/charts/composition-chart/legend.tsx';
export { type CompositionChartMessages, compositionChartMessages } from '@/shared/ui/charts/composition-chart/messages.ts';
export type { CompositionSeries as CompositionChartSeries } from '@/shared/ui/charts/composition-chart/model.ts';
export { CompositionChartPlot } from '@/shared/ui/charts/composition-chart/plot.tsx';
