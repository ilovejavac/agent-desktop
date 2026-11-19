// beUI registry · sankey-chart · https://beui.dev/r/sankey-chart.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import { type SankeyChartProps, SankeyContext, useSankeyModel } from '@/shared/ui/charts/sankey-chart/context.tsx';
import { SankeyChartPlot } from '@/shared/ui/charts/sankey-chart/plot.tsx';
import { SankeyChartTooltip } from '@/shared/ui/charts/sankey-chart/tooltip.tsx';

/**
 * Weighted flows between nodes, laid out in columns from sources to outcomes.
 * Compose Plot and Tooltip, or omit children for the complete chart.
 *
 * ```tsx
 * <SankeyChart nodes={nodes} links={links} formatValue={usd}>
 *   <SankeyChartPlot />
 *   <SankeyChartTooltip />
 * </SankeyChart>
 * ```
 */
export function SankeyChart({
    nodes,
    links,
    label,
    formatValue,
    colors,
    nodeWidth,
    nodePadding,
    activeId,
    defaultActiveId,
    onActiveChange,
    labels,
    className,
    children,
    ...props
}: SankeyChartProps) {
    const model = useSankeyModel({
        nodes,
        links,
        label,
        formatValue,
        colors,
        nodeWidth,
        nodePadding,
        activeId,
        defaultActiveId,
        onActiveChange,
        labels,
    });
    const { t } = model;
    return (
        <SankeyContext.Provider value={model}>
            <section aria-label={model.label} {...props} data-slot="sankey-chart" className={cn('w-full min-w-0', className)}>
                {children === undefined ? (
                    <>
                        <SankeyChartPlot />
                        <SankeyChartTooltip />
                    </>
                ) : (
                    children
                )}
                <div className="sr-only">
                    <table>
                        <caption>{t('tableCaption', { label: model.label })}</caption>
                        <thead>
                            <tr>
                                <th scope="col">{t('flow')}</th>
                                <th scope="col">{t('value')}</th>
                                <th scope="col">{t('shareOfSource')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {model.flows.map((flow) => (
                                <tr key={flow.id}>
                                    <th scope="row">{t('flowRow', { source: flow.source, target: flow.target })}</th>
                                    <td>{model.formatValue(flow.value)}</td>
                                    <td>{flow.share ? `${(flow.share * 100).toFixed(1)}%` : ''}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </SankeyContext.Provider>
    );
}

export { type SankeyActive, type SankeyChartProps, useSankeyChart } from '@/shared/ui/charts/sankey-chart/context.tsx';
export { type SankeyChartMessages, sankeyChartMessages } from '@/shared/ui/charts/sankey-chart/messages.ts';
export type {
    PlacedLink as SankeyPlacedLink,
    PlacedNode as SankeyPlacedNode,
    SankeyLink,
    SankeyNode,
} from '@/shared/ui/charts/sankey-chart/model.ts';
export { SankeyChartPlot, type SankeyChartPlotProps } from '@/shared/ui/charts/sankey-chart/plot.tsx';
export { SankeyChartTooltip, type SankeyChartTooltipProps } from '@/shared/ui/charts/sankey-chart/tooltip.tsx';
