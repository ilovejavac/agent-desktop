// beUI registry · registry:components/charts/returns-calendar/types.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ReactNode } from 'react';
import type { ReturnsCalendarMessages } from '@/shared/ui/charts/returns-calendar/messages.ts';

/** Zero-based row and month; month 12 selects the year total. */
export type ReturnsCalendarCell = { y: number; m: number };

export interface ReturnsCalendarSelection {
    start: ReturnsCalendarCell;
    end?: ReturnsCalendarCell;
}

export interface ReturnsCalendarProps {
    /** Row labels, one per row of `returns`. */
    years?: number[];
    /** `returns[year][month]` in percent, twelve months per row. */
    returns?: number[][];
    className?: string;
    children?: ReactNode;
    selection?: ReturnsCalendarSelection | null;
    defaultSelection?: ReturnsCalendarSelection | null;
    onSelectionChange?: (selection: ReturnsCalendarSelection | null) => void;
    /** Override any built-in string. */
    labels?: Partial<ReturnsCalendarMessages>;
}

export interface ReturnsCalendarTooltipData {
    label: string;
    value: number;
    note: string | null;
}
