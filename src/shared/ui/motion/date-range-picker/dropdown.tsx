// beUI registry · registry:components/motion/date-range-picker/dropdown.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { cn } from "@/lib/utils.ts";
import { DateRangePickerCalendar } from "@/shared/ui/motion/date-range-picker/calendar.tsx";
import { DateRangePickerContent } from "@/shared/ui/motion/date-range-picker/content.tsx";
import { DateRangePicker } from "@/shared/ui/motion/date-range-picker/root.tsx";
import { DateRangePickerTrigger } from "@/shared/ui/motion/date-range-picker/trigger.tsx";
import type { DateRangePickerProps } from "@/shared/ui/motion/date-range-picker/types.ts";

export interface DateRangePickerDropdownProps
  extends Omit<DateRangePickerProps, "children"> {
  /** Trigger text while no range is picked. Default: "Select dates" */
  placeholder?: string;
  /** Classes merged onto the trigger button. */
  triggerClassName?: string;
  /** Classes merged onto the calendar. */
  calendarClassName?: string;
}
/** Convenience composition of the root, trigger, content and calendar. */
export function DateRangePickerDropdown({
  placeholder,
  triggerClassName,
  calendarClassName,
  autoFocus = true,
  showSummary = false,
  ...props
}: DateRangePickerDropdownProps) {
  return (
    <DateRangePicker {...props} autoFocus={autoFocus} showSummary={showSummary}>
      <DateRangePickerTrigger
        placeholder={placeholder}
        className={triggerClassName}
      />
      <DateRangePickerContent autoFocus={autoFocus}>
        <DateRangePickerCalendar
          className={cn("w-full rounded-none border-0", calendarClassName)}
        />
      </DateRangePickerContent>
    </DateRangePicker>
  );
}
