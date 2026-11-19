// beUI registry · heat-calendar · https://beui.dev/r/heat-calendar.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import { HeatCalendarContext, useHeatCalendarModel } from '@/shared/ui/charts/heat-calendar/context.ts';
import { HeatCalendarGrid } from '@/shared/ui/charts/heat-calendar/grid.tsx';
import { HeatCalendarLegend } from '@/shared/ui/charts/heat-calendar/legend.tsx';
import { HeatCalendarTooltip } from '@/shared/ui/charts/heat-calendar/tooltip.tsx';
import type { HeatCalendarProps } from '@/shared/ui/charts/heat-calendar/types.ts';

/** Compose Grid, Tooltip and Legend, or omit children for the complete chart. */
export function HeatCalendar({ children, className, ...props }: HeatCalendarProps) {
    const model = useHeatCalendarModel(props);
    return (
        <HeatCalendarContext.Provider value={model}>
            <div className={cn('w-fit max-w-full', className)}>
                {children === undefined ? (
                    <>
                        <HeatCalendarGrid>
                            <HeatCalendarTooltip />
                        </HeatCalendarGrid>
                        <HeatCalendarLegend />
                    </>
                ) : (
                    children
                )}
            </div>
        </HeatCalendarContext.Provider>
    );
}

export { useHeatCalendar } from '@/shared/ui/charts/heat-calendar/context.ts';
export { HeatCalendarGrid } from '@/shared/ui/charts/heat-calendar/grid.tsx';
export { HeatCalendarLegend } from '@/shared/ui/charts/heat-calendar/legend.tsx';
export { type HeatCalendarMessages, heatCalendarMessages } from '@/shared/ui/charts/heat-calendar/messages.ts';
export { HeatCalendarTooltip } from '@/shared/ui/charts/heat-calendar/tooltip.tsx';
export type { HeatCalendarCell, HeatCalendarProps, HeatCalendarSelection } from '@/shared/ui/charts/heat-calendar/types.ts';
