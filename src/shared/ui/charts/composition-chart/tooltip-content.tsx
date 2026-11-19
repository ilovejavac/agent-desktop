// beUI registry · registry:components/charts/composition-chart/tooltip-content.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { NumberTicker } from '@/shared/ui/motion/number-ticker.tsx';
import { cn } from '@/lib/utils.ts';
import { useCompositionChart } from '@/shared/ui/charts/composition-chart/context.tsx';

export function CompositionTooltipContent({ className }: { className?: string }) {
    const { column, formatValue, t } = useCompositionChart();
    if (!column) return null;
    return (
        <span className={cn('block w-72 max-w-full min-w-0', className)}>
            <span className="mb-2 block text-xs font-medium">{column.id}</span>
            {column.valid ? (
                <span className="grid gap-2">
                    {column.segments.map((row) => (
                        <span key={row.id} className="flex items-center gap-2 text-[11px]">
                            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                            <span className="min-w-0 flex-1 truncate">{row.name}</span>
                            <span
                                className="max-w-28 shrink-0 truncate text-muted-foreground tabular-nums"
                                title={formatValue(row.value ?? 0)}>
                                <NumberTicker
                                    value={row.value ?? 0}
                                    // Keep the consumer's exact formatting, including fractional values and units.
                                    format={() => formatValue(row.value ?? 0)}
                                    startOnView={false}
                                    duration={0.2}
                                    stagger={0}
                                    className="whitespace-pre"
                                />
                            </span>
                            <span className="w-12 shrink-0 text-right font-mono tabular-nums">
                                <NumberTicker
                                    value={row.share}
                                    format={() => row.share.toFixed(1)}
                                    suffix="%"
                                    startOnView={false}
                                    duration={0.2}
                                    stagger={0}
                                />
                            </span>
                        </span>
                    ))}
                </span>
            ) : (
                <span className="block text-xs text-muted-foreground">{t('incomplete')}</span>
            )}
        </span>
    );
}
