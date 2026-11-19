// beUI registry · treemap · https://beui.dev/r/treemap.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import { TreemapContext, type TreemapProps, useTreemapModel } from '@/shared/ui/charts/treemap/context.ts';
import { TreemapLegend } from '@/shared/ui/charts/treemap/legend.tsx';
import { TreemapPlot } from '@/shared/ui/charts/treemap/plot.tsx';
import { TreemapTooltip } from '@/shared/ui/charts/treemap/tooltip.tsx';

/** Compose Plot, Tooltip and Legend, or omit children for the complete chart. */
export function Treemap({
    data,
    label,
    formatValue,
    colors,
    textColor,
    activeId,
    defaultActiveId,
    onActiveChange,
    labels,
    className,
    children,
    ...props
}: TreemapProps) {
    const model = useTreemapModel({
        data,
        label,
        formatValue,
        colors,
        textColor,
        activeId,
        defaultActiveId,
        onActiveChange,
        labels,
    });
    const { t } = model;
    return (
        <TreemapContext.Provider value={model}>
            <section aria-label={model.label} {...props} data-slot="treemap" className={cn('min-w-0 w-full space-y-4', className)}>
                {children === undefined ? (
                    <>
                        <TreemapPlot />
                        <TreemapTooltip />
                        <TreemapLegend />
                    </>
                ) : (
                    children
                )}
                <div className="sr-only">
                    <table>
                        <caption>{t('tableCaption', { label: model.label })}</caption>
                        <thead>
                            <tr>
                                <th scope="col">{t('item')}</th>
                                <th scope="col">{t('value')}</th>
                                <th scope="col">{t('share')}</th>
                                <th scope="col">{t('details')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {model.items.map((item) => (
                                <tr key={item.id}>
                                    <th scope="row">{item.path.join(' / ')}</th>
                                    <td>{model.formatValue(item.value)}</td>
                                    <td>{(item.share * 100).toFixed(1)}%</td>
                                    <td>{item.description ?? ''}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </TreemapContext.Provider>
    );
}

export type { TreemapProps } from '@/shared/ui/charts/treemap/context.ts';
export { useTreemap } from '@/shared/ui/charts/treemap/context.ts';
export type { TreemapLegendProps } from '@/shared/ui/charts/treemap/legend.tsx';
export { TreemapLegend } from '@/shared/ui/charts/treemap/legend.tsx';
export { type TreemapMessages, treemapMessages } from '@/shared/ui/charts/treemap/messages.ts';
export type { TreemapGroup, TreemapItem, TreemapLeaf, TreemapNode, TreemapTile } from '@/shared/ui/charts/treemap/model.ts';
export type { TreemapPlotProps } from '@/shared/ui/charts/treemap/plot.tsx';
export { TreemapPlot } from '@/shared/ui/charts/treemap/plot.tsx';
export type { TreemapTooltipProps } from '@/shared/ui/charts/treemap/tooltip.tsx';
export { TreemapTooltip } from '@/shared/ui/charts/treemap/tooltip.tsx';
