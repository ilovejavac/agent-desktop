// beUI registry · registry:components/charts/bump-chart/legend.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { cn } from '@/lib/utils.ts';
import { useBumpChart } from '@/shared/ui/charts/bump-chart/context.tsx';

export function BumpChartLegend({ className }: { className?: string }) {
    const { rows, pinned, highlighted, select, setHovered, setFocused, canHover, t } = useBumpChart();
    return (
        <div className={cn('grid grid-cols-2 gap-x-5 gap-y-1 sm:grid-cols-3', className)}>
            {rows.map((row) => {
                const first = row.ranks[0];
                const last = row.ranks.at(-1);
                const gain = first != null && last != null ? first - last : null;
                return (
                    <button
                        key={row.id}
                        type="button"
                        aria-label={t('highlight', { name: row.name })}
                        aria-pressed={pinned === row.id}
                        onClick={() => select(pinned === row.id ? null : row.id)}
                        onPointerEnter={() => {
                            if (canHover) setHovered(row.id);
                        }}
                        onPointerLeave={() => setHovered(null)}
                        onFocus={() => setFocused(row.id)}
                        onBlur={() => setFocused(null)}
                        onKeyDown={(event) => {
                            if (event.key === 'Escape') {
                                select(null);
                                setFocused(null);
                                setHovered(null);
                            }
                        }}
                        className={cn(
                            'flex min-w-0 items-center gap-2 rounded-md px-2 py-2.5 text-xs text-foreground transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                            highlighted && highlighted !== row.id && 'opacity-35',
                            pinned === row.id && 'bg-muted/60',
                        )}>
                        <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                        <span className="truncate">{row.name}</span>
                        <span className="ml-auto font-mono tabular-nums">{last == null ? '—' : `#${last}`}</span>
                        <span
                            className="min-w-5 text-right font-mono text-[10px] tabular-nums text-muted-foreground"
                            title={
                                gain == null
                                    ? t('changeUnavailable')
                                    : gain === 0
                                      ? t('unchanged')
                                      : Math.abs(gain) === 1
                                        ? t(gain > 0 ? 'upOne' : 'downOne')
                                        : t(gain > 0 ? 'up' : 'down', { count: Math.abs(gain) })
                            }>
                            {gain == null || gain === 0 ? '—' : `${gain > 0 ? '↑' : '↓'}${Math.abs(gain)}`}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
