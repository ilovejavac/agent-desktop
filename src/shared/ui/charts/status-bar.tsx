// beUI registry · status-bar · https://beui.dev/r/status-bar.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import { StatusBarContext, type StatusBarProps, useStatusBarModel } from '@/shared/ui/charts/status-bar/context.ts';
import { StatusBarLegend } from '@/shared/ui/charts/status-bar/legend.tsx';
import { StatusBarPlot } from '@/shared/ui/charts/status-bar/plot.tsx';
import { StatusBarTooltip } from '@/shared/ui/charts/status-bar/tooltip.tsx';

/** Compose Plot, Tooltip, and Legend, or omit children for the complete chart. */
export function StatusBar({
    data,
    statuses,
    label,
    activeId,
    defaultActiveId,
    onActiveChange,
    labels,
    children,
    className,
    ...props
}: StatusBarProps) {
    const model = useStatusBarModel({
        data,
        statuses,
        label,
        activeId,
        defaultActiveId,
        onActiveChange,
        labels,
    });
    const { t } = model;
    return (
        <StatusBarContext.Provider value={model}>
            <section aria-label={model.label} {...props} data-slot="status-bar" className={cn('min-w-0 w-full space-y-3', className)}>
                {children === undefined ? (
                    <>
                        <StatusBarPlot />
                        <StatusBarTooltip />
                        <StatusBarLegend />
                    </>
                ) : (
                    children
                )}
                {/* Color is never the only way to read the history. The complete data
            stays available to screen readers without dozens of tab stops. */}
                <div className="sr-only">
                    <table>
                        <caption>{t('tableCaption', { label: model.label })}</caption>
                        <thead>
                            <tr>
                                <th scope="col">{t('period')}</th>
                                <th scope="col">{t('status')}</th>
                                <th scope="col">{t('details')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {model.rows.map(({ datum, status }) => (
                                <tr key={datum.id}>
                                    <th scope="row">{datum.label}</th>
                                    <td>{status.label}</td>
                                    <td>{datum.description ?? ''}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </StatusBarContext.Provider>
    );
}

export type { StatusBarDatum, StatusBarProps, StatusBarStatus } from '@/shared/ui/charts/status-bar/context.ts';
export { STATUS_BAR_STATUSES, useStatusBar } from '@/shared/ui/charts/status-bar/context.ts';
export type { StatusBarLegendProps } from '@/shared/ui/charts/status-bar/legend.tsx';
export { StatusBarLegend } from '@/shared/ui/charts/status-bar/legend.tsx';
export { type StatusBarMessages, statusBarMessages } from '@/shared/ui/charts/status-bar/messages.ts';
export type { StatusBarPlotProps } from '@/shared/ui/charts/status-bar/plot.tsx';
export { StatusBarPlot } from '@/shared/ui/charts/status-bar/plot.tsx';
export type { StatusBarTooltipData, StatusBarTooltipProps } from '@/shared/ui/charts/status-bar/tooltip.tsx';
export { StatusBarTooltip } from '@/shared/ui/charts/status-bar/tooltip.tsx';
