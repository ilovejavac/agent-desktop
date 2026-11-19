// beUI registry · registry:components/charts/volume-profile/summary.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { cn } from '@/lib/utils.ts';
import { useVolumeProfile } from '@/shared/ui/charts/volume-profile/context.ts';

export function VolumeProfileSummary({ className }: { className?: string }) {
    const { rows, totalVolume, poc, valueArea, formatPrice, formatVolume, unit, color, pocColor, t } = useVolumeProfile();
    if (!rows.length) return null;
    return (
        <dl className={cn('grid grid-cols-2 gap-x-4 gap-y-4 border-t border-border pt-4 text-xs sm:grid-cols-3', className)}>
            <div className="space-y-1.5">
                <dt className="text-muted-foreground">{t('totalVolume')}</dt>
                <dd className="font-mono font-medium tabular-nums">{t('amount', { volume: formatVolume(totalVolume), unit })}</dd>
            </div>
            <div className="space-y-1.5">
                <dt className="flex items-center gap-1.5 text-muted-foreground">
                    <span aria-hidden="true" className="size-1.5 rounded-full" style={{ backgroundColor: pocColor }} />
                    {t('poc')}
                </dt>
                <dd className="font-mono font-medium tabular-nums">{poc ? formatPrice(poc.price) : '—'}</dd>
            </div>
            {valueArea ? (
                <div className="col-span-2 space-y-1.5 sm:col-span-1">
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                        <span aria-hidden="true" className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
                        {t('valueArea', { target: Math.round(valueArea.target * 100) })}
                    </dt>
                    <dd className="font-mono font-medium tabular-nums">
                        {formatPrice(valueArea.priceLow)} – {formatPrice(valueArea.priceHigh)}
                    </dd>
                    <dd className="text-muted-foreground">{t('shareOfVolume', { share: `${(valueArea.share * 100).toFixed(1)}%` })}</dd>
                </div>
            ) : null}
        </dl>
    );
}
