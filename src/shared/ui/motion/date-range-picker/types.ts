// beUI registry · registry:components/motion/date-range-picker/types.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ReactNode } from 'react';
import type { DateRangePickerMessages } from '@/shared/ui/motion/date-range-picker/messages.ts';

/** Calendar dates, independent of a browser's timezone: YYYY-MM-DD. */
export interface DateRange {
    from: string;
    to?: string;
}
export interface DateRangePreset {
    label: string;
    value: DateRange;
}
export interface DateRangePickerProps {
    value?: DateRange | null;
    defaultValue?: DateRange | null;
    onValueChange?: (range: DateRange | null) => void;
    defaultMonth?: string;
    min?: string;
    max?: string;
    isDateDisabled?: (date: string) => boolean;
    presets?: DateRangePreset[];
    locale?: string;
    label?: string;
    disabled?: boolean;
    /** Move focus to the active date on mount, for use inside a popover. */
    autoFocus?: boolean;
    /** Show the start/end summary above the calendar. Default true. */
    showSummary?: boolean;
    className?: string;
    /** Compose custom controls; omitted children render the inline calendar. */
    children?: ReactNode;
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    /** Close an open popover after a complete range or preset. Default false. */
    closeOnSelect?: boolean;
    /** Override any built-in string. */
    labels?: Partial<DateRangePickerMessages>;
}
