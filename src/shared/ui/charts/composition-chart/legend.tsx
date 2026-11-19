// beUI registry · registry:components/charts/composition-chart/legend.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { cn } from '@/lib/utils.ts';
import { useCompositionChart } from '@/shared/ui/charts/composition-chart/context.tsx';

export function CompositionChartLegend({ className }: { className?: string }) {
    const { column, highlight, pinned, setPinned, setHovered, setFocused, canHover, formatValue, t } = useCompositionChart();
    if (!column) return null;
    return (
        <div className={cn('grid min-w-0 grid-cols-2 gap-x-4 gap-y-1 @min-[480px]:grid-cols-3 @min-[900px]:grid-cols-6', className)}>
            {column.segments.map((row) => (
                <button
                    key={row.id}
                    type="button"
                    aria-label={t('highlight', { name: row.name })}
                    aria-pressed={pinned === row.id}
                    onClick={() => setPinned(pinned === row.id ? null : row.id)}
                    onPointerEnter={() => {
                        if (canHover) setHovered(row.id);
                    }}
                    onPointerLeave={() => setHovered(null)}
                    onFocus={() => setFocused(row.id)}
                    onBlur={() => setFocused(null)}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                            setPinned(null);
                            setHovered(null);
                            setFocused(null);
                        }
                    }}
                    className={cn(
                        'flex min-h-12 min-w-0 items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-xs transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        pinned === row.id && 'bg-muted/60',
                        highlight && highlight !== row.id && 'opacity-40',
                    )}>
                    <span aria-hidden="true" className="h-6 w-1 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                    <span className="grid min-w-0 gap-0.5">
                        <span className="truncate text-muted-foreground">{row.name}</span>
                        <span
                            title={row.value === null ? t('missingValue') : formatValue(row.value)}
                            className="shrink-0 font-mono tabular-nums">
                            {column.valid ? `${row.share.toFixed(1)}%` : '—'}
                        </span>
                    </span>
                </button>
            ))}
        </div>
    );
}
