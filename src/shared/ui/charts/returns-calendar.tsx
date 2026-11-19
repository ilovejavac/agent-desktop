// beUI registry · returns-calendar · https://beui.dev/r/returns-calendar.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { cn } from '@/lib/utils.ts';
import { ReturnsCalendarContext, useReturnsCalendarModel } from '@/shared/ui/charts/returns-calendar/context.ts';
import { ReturnsCalendarGrid } from '@/shared/ui/charts/returns-calendar/grid.tsx';
import { ReturnsCalendarTooltip } from '@/shared/ui/charts/returns-calendar/tooltip.tsx';
import type { ReturnsCalendarProps } from '@/shared/ui/charts/returns-calendar/types.ts';

/** Compose Grid and Tooltip, or omit children for the complete chart. */
export function ReturnsCalendar({ children, className, ...props }: ReturnsCalendarProps) {
    const model = useReturnsCalendarModel(props);
    return (
        <ReturnsCalendarContext.Provider value={model}>
            <div className={cn('w-[480px] max-w-full [--ink-l:0.5] dark:[--ink-l:1]', className)}>
                {children === undefined ? (
                    <ReturnsCalendarGrid>
                        <ReturnsCalendarTooltip />
                    </ReturnsCalendarGrid>
                ) : (
                    children
                )}
            </div>
        </ReturnsCalendarContext.Provider>
    );
}

export { useReturnsCalendar } from '@/shared/ui/charts/returns-calendar/context.ts';
export { ReturnsCalendarGrid } from '@/shared/ui/charts/returns-calendar/grid.tsx';
export { type ReturnsCalendarMessages, returnsCalendarMessages } from '@/shared/ui/charts/returns-calendar/messages.ts';
export { ReturnsCalendarTooltip } from '@/shared/ui/charts/returns-calendar/tooltip.tsx';
export type {
    ReturnsCalendarProps,
    ReturnsCalendarSelection,
    ReturnsCalendarTooltipData,
} from '@/shared/ui/charts/returns-calendar/types.ts';

// A local type alias keeps docgen from listing this data shape as a component.
export type ReturnsCalendarCell = import('@/shared/ui/charts/returns-calendar/types.ts').ReturnsCalendarCell;
