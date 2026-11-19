// beUI registry · candlestick-chart · https://beui.dev/r/candlestick-chart.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import {
    type CandlestickChartProps,
    CandlestickContext,
    useCandlestickModel
} from '@/shared/ui/charts/candlestick-chart/context.tsx';
import { CandlestickChartLegend } from '@/shared/ui/charts/candlestick-chart/legend.tsx';
import { CandlestickChartPlot } from '@/shared/ui/charts/candlestick-chart/plot.tsx';

/**
 * OHLC candles with volume, a last-price line, and a crosshair readout.
 *
 * ```tsx
 * <CandlestickChart candles={candles} lastPrice={last} formatPrice={usd}>
 *   <CandlestickChartLegend />
 *   <CandlestickChartPlot height={360} />
 * </CandlestickChart>
 * ```
 */
export function CandlestickChart({ className, children, ...props }: CandlestickChartProps) {
    const model = useCandlestickModel(props);
    return (
        <CandlestickContext.Provider value={model}>
            <div className={cn('w-full', className)}>
                {children ?? (
                    <div className="grid gap-3">
                        <CandlestickChartLegend />
                        <CandlestickChartPlot />
                    </div>
                )}
            </div>
        </CandlestickContext.Provider>
    );
}

export {
    type Candle,
    type CandlestickChartMessages,
    type CandlestickChartProps,
    candlestickChartMessages,
    useCandlestickChart,
} from '@/shared/ui/charts/candlestick-chart/context.tsx';
export { CandlestickChartLegend, type CandlestickChartLegendProps } from '@/shared/ui/charts/candlestick-chart/legend.tsx';
export { CandlestickChartPlot, type CandlestickChartPlotProps } from '@/shared/ui/charts/candlestick-chart/plot.tsx';
