// beUI registry · date-range-picker · https://beui.dev/r/date-range-picker.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { useDateRangePickerContext } from "@/shared/ui/motion/date-range-picker/context.ts";

// Re-exports stay in the order the API table lists them.
export { DateRangePicker } from "@/shared/ui/motion/date-range-picker/root.tsx";
export {
  DateRangePickerCalendar,
  type DateRangePickerCalendarProps,
} from "@/shared/ui/motion/date-range-picker/calendar.tsx";
export {
  DateRangePickerSummary,
  type DateRangePickerSummaryProps,
} from "@/shared/ui/motion/date-range-picker/summary.tsx";
export {
  DateRangePickerHeader,
  type DateRangePickerHeaderProps,
} from "@/shared/ui/motion/date-range-picker/header.tsx";
export {
  DateRangePickerGrid,
  type DateRangePickerGridProps,
} from "@/shared/ui/motion/date-range-picker/grid.tsx";
export {
  DateRangePickerSelection,
  type DateRangePickerSelectionProps,
} from "@/shared/ui/motion/date-range-picker/selection.tsx";
export {
  DateRangePickerClear,
  type DateRangePickerClearProps,
} from "@/shared/ui/motion/date-range-picker/clear.tsx";
export {
  DateRangePickerFooter,
  type DateRangePickerFooterProps,
} from "@/shared/ui/motion/date-range-picker/footer.tsx";
export {
  DateRangePickerPresets,
  type DateRangePickerPresetsProps,
} from "@/shared/ui/motion/date-range-picker/presets.tsx";
export {
  DateRangePickerPreset,
  type DateRangePickerPresetProps,
} from "@/shared/ui/motion/date-range-picker/preset.tsx";
export {
  DateRangePickerTrigger,
  type DateRangePickerTriggerProps,
} from "@/shared/ui/motion/date-range-picker/trigger.tsx";
export {
  DateRangePickerContent,
  type DateRangePickerContentProps,
} from "@/shared/ui/motion/date-range-picker/content.tsx";
export {
  DateRangePickerDropdown,
  type DateRangePickerDropdownProps,
} from "@/shared/ui/motion/date-range-picker/dropdown.tsx";
export {
  type DateRangePickerMessages,
  dateRangePickerMessages,
} from "@/shared/ui/motion/date-range-picker/messages.ts";
export type {
  DateRange,
  DateRangePickerProps,
  DateRangePreset,
} from "@/shared/ui/motion/date-range-picker/types.ts";

/** State shared by built-in parts and custom date range controls. */
export function useDateRangePicker() {
  const ctx = useDateRangePickerContext("useDateRangePicker");
  return {
    value: ctx.value,
    setValue: ctx.change,
    open: ctx.open,
    setOpen: ctx.setOpen,
    month: ctx.month,
    view: ctx.view,
    label: ctx.label,
    locale: ctx.locale,
    disabled: ctx.disabled,
    selectDate: ctx.select,
    clear: ctx.clear,
    goToMonth: ctx.goToMonth,
    previous: () => !ctx.previousDisabled && ctx.page(-1),
    next: () => !ctx.nextDisabled && ctx.page(1),
    previousDisabled: ctx.previousDisabled,
    nextDisabled: ctx.nextDisabled,
    chooseMonth: () => ctx.openChoices("months"),
    chooseYear: () => ctx.openChoices("years"),
  };
}
