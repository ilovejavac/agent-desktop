// beUI registry · registry:components/charts/bump-chart/plot.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { cn } from '@/lib/utils.ts';
import { useBumpChart } from '@/shared/ui/charts/bump-chart/context.tsx';
import { PLOT } from '@/shared/ui/charts/bump-chart/model.ts';
import { BumpChartPoint } from '@/shared/ui/charts/bump-chart/point.tsx';
import { BumpChartSeriesPath } from '@/shared/ui/charts/bump-chart/series.tsx';
import { pointKey, useBumpGeometry } from '@/shared/ui/charts/bump-chart/use-geometry.ts';

export function BumpChartPlot({ className }: { className?: string }) {
    const { rows, ranks, height, x, y, periods, label, reduce, t } = useBumpChart();
    const positions = useBumpGeometry(
        rows.flatMap((row) =>
            row.ranks.flatMap((rank, index) => (rank == null ? [] : [{ key: pointKey(row.id, periods[index]), x: x(index), y: y(rank) }])),
        ),
        !!reduce,
    );
    if (!periods.length || !ranks.length)
        return <div className={cn('py-16 text-center text-sm text-muted-foreground', className)}>{t('empty')}</div>;
    // Keep labels and rank dots readable inside narrow preview containers.
    const width = Math.max(PLOT.width, periods.length * 64);
    return (
        <section
            aria-label={t('plot', { label })}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll this overflow region.
            tabIndex={0}
            className={cn('overflow-x-auto rounded-lg focus-visible:outline-2 focus-visible:outline-ring', className)}>
            <div className="relative" style={{ minWidth: width }}>
                <svg role="img" aria-label={label} viewBox={`0 0 ${PLOT.width} ${height}`} className="block w-full overflow-visible">
                    <title>{label}</title>
                    <desc>{t('description')}</desc>
                    {ranks.map((rank) => (
                        <line
                            key={rank}
                            x1={PLOT.left}
                            x2={PLOT.width - PLOT.right}
                            y1={y(rank)}
                            y2={y(rank)}
                            className="stroke-border"
                            strokeDasharray="2 5"
                        />
                    ))}
                    {periods.map((period, index) => (
                        <text
                            key={period}
                            x={x(index)}
                            y={height - 8}
                            textAnchor="middle"
                            className="fill-muted-foreground font-mono text-[10px]">
                            {period}
                        </text>
                    ))}
                    {rows.map((row, index) => (
                        <BumpChartSeriesPath
                            key={row.id}
                            row={row}
                            index={index}
                            positions={periods.map((period) => positions.get(pointKey(row.id, period)) ?? null)}
                        />
                    ))}
                </svg>
                <div className="pointer-events-none absolute inset-0 overflow-clip">
                    {rows.map((row, seriesIndex) =>
                        row.ranks.map((rank, point) =>
                            rank == null ? null : (
                                <BumpChartPoint
                                    key={`${row.id}-${periods[point]}`}
                                    seriesId={row.id}
                                    period={periods[point]}
                                    seriesIndex={seriesIndex}
                                    position={positions.get(pointKey(row.id, periods[point]))}
                                />
                            ),
                        ),
                    )}
                </div>
            </div>
            <table className="sr-only">
                <caption>{t('caption', { label })}</caption>
                <thead>
                    <tr>
                        <th scope="col">{t('series')}</th>
                        {periods.map((period) => (
                            <th key={period} scope="col">
                                {period}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.id}>
                            <th scope="row">{row.name}</th>
                            {row.ranks.map((rank, index) => (
                                <td key={periods[index]}>{rank ?? t('noData')}</td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </section>
    );
}
