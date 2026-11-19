// beUI registry · price-target-fan · https://beui.dev/r/price-target-fan.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import { PriceTargetFanContext, usePriceTargetFanModel } from '@/shared/ui/charts/price-target-fan/context.ts';
import { PriceTargetFanHeader } from '@/shared/ui/charts/price-target-fan/header.tsx';
import { PriceTargetFanPlot } from '@/shared/ui/charts/price-target-fan/plot.tsx';
import type { PriceTargetFanProps } from '@/shared/ui/charts/price-target-fan/types.ts';

/** Owns chart data and interaction; children may replace or rearrange the default parts. */
export function PriceTargetFan({ children, className, ...props }: PriceTargetFanProps) {
    const model = usePriceTargetFanModel(props);
    return (
        <PriceTargetFanContext.Provider value={model}>
            <div className={cn('w-[520px] max-w-full [--ink-l:0.5] dark:[--ink-l:1]', className)}>
                {children === undefined ? (
                    <>
                        <PriceTargetFanHeader />
                        <PriceTargetFanPlot />
                    </>
                ) : (
                    children
                )}
            </div>
        </PriceTargetFanContext.Provider>
    );
}

export { usePriceTargetFan } from '@/shared/ui/charts/price-target-fan/context.ts';
export { PriceTargetFanHeader } from '@/shared/ui/charts/price-target-fan/header.tsx';
export { type PriceTargetFanMessages, priceTargetFanMessages } from '@/shared/ui/charts/price-target-fan/messages.ts';
export { PriceTargetFanAxes, PriceTargetFanPlot, PriceTargetFanSvg } from '@/shared/ui/charts/price-target-fan/plot.tsx';
export {
    PriceTargetFanCursor,
    PriceTargetFanHistory,
    PriceTargetFanNow,
    PriceTargetFanTargets,
} from '@/shared/ui/charts/price-target-fan/series.tsx';
export { PriceTargetFanTooltip } from '@/shared/ui/charts/price-target-fan/tooltip.tsx';
export type {
    PriceHistoryPoint,
    PriceTarget,
    PriceTargetFanActive,
    PriceTargetFanProps,
} from '@/shared/ui/charts/price-target-fan/types.ts';
