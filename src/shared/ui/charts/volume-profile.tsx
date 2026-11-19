// beUI registry · volume-profile · https://beui.dev/r/volume-profile.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import {
    useVolumeProfileModel,
    VolumeProfileContext,
    type VolumeProfileProps
} from '@/shared/ui/charts/volume-profile/context.ts';
import { VolumeProfilePlot } from '@/shared/ui/charts/volume-profile/plot.tsx';
import { VolumeProfileSummary } from '@/shared/ui/charts/volume-profile/summary.tsx';
import { VolumeProfileTooltip } from '@/shared/ui/charts/volume-profile/tooltip.tsx';

/** Compose Plot, Tooltip and Summary, or omit children for the complete chart. */
export function VolumeProfile({
    data,
    label,
    unit,
    formatPrice,
    formatVolume,
    valueArea,
    color,
    pocColor,
    activeId,
    defaultActiveId,
    onActiveChange,
    labels,
    className,
    children,
    ...props
}: VolumeProfileProps) {
    const model = useVolumeProfileModel({
        data,
        label,
        unit,
        formatPrice,
        formatVolume,
        valueArea,
        color,
        pocColor,
        activeId,
        defaultActiveId,
        onActiveChange,
        labels,
    });
    return (
        <VolumeProfileContext.Provider value={model}>
            <section aria-label={model.label} {...props} data-slot="volume-profile" className={cn('min-w-0 w-full space-y-5', className)}>
                {children === undefined ? (
                    <>
                        <VolumeProfilePlot />
                        <VolumeProfileTooltip />
                        <VolumeProfileSummary />
                    </>
                ) : (
                    children
                )}
                <div className="sr-only">
                    <table>
                        <caption>{model.t('caption', { label: model.label })}</caption>
                        <thead>
                            <tr>
                                <th scope="col">{model.t('priceRange')}</th>
                                <th scope="col">{model.t('volume', { unit: model.unit })}</th>
                                <th scope="col">{model.t('share')}</th>
                                <th scope="col">{model.t('level')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {model.rows.map((row) => (
                                <tr key={row.id}>
                                    <th scope="row">
                                        {model.t('range', {
                                            low: model.formatPrice(row.priceLow),
                                            high: model.formatPrice(row.priceHigh),
                                        })}
                                    </th>
                                    <td>{model.formatVolume(row.volume)}</td>
                                    <td>{(row.share * 100).toFixed(1)}%</td>
                                    <td>
                                        {row.isPoc
                                            ? model.t('poc')
                                            : row.inValueArea
                                              ? model.t('inside')
                                              : model.valueArea
                                                ? model.t('outside')
                                                : '—'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </VolumeProfileContext.Provider>
    );
}

export type { VolumeProfileProps } from '@/shared/ui/charts/volume-profile/context.ts';
export { useVolumeProfile } from '@/shared/ui/charts/volume-profile/context.ts';
export { type VolumeProfileMessages, volumeProfileMessages } from '@/shared/ui/charts/volume-profile/messages.ts';
export type { VolumeProfileBin, VolumeProfileRow } from '@/shared/ui/charts/volume-profile/model.ts';
export type { VolumeProfilePlotProps } from '@/shared/ui/charts/volume-profile/plot.tsx';
export { VolumeProfilePlot } from '@/shared/ui/charts/volume-profile/plot.tsx';
export { VolumeProfileSummary } from '@/shared/ui/charts/volume-profile/summary.tsx';
export type { VolumeProfileTooltipProps } from '@/shared/ui/charts/volume-profile/tooltip.tsx';
export { VolumeProfileTooltip } from '@/shared/ui/charts/volume-profile/tooltip.tsx';
