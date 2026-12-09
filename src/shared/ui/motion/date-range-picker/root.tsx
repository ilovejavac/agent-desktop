// beUI registry · registry:components/motion/date-range-picker/root.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { MorphPopover } from "@/shared/ui/motion/popover-morph.tsx";
import { cn } from "@/lib/utils.ts";
import { DateRangePickerCalendar } from "@/shared/ui/motion/date-range-picker/calendar.tsx";
import { DateRangePickerContext } from "@/shared/ui/motion/date-range-picker/context.ts";
import type { DateRangePickerProps } from "@/shared/ui/motion/date-range-picker/types.ts";
import { useDateRangePickerController } from "@/shared/ui/motion/date-range-picker/use-date-range-picker.ts";

/** Range state and popover root. Without children, renders the inline calendar. */
export function DateRangePicker({
  children,
  className,
  ...props
}: DateRangePickerProps) {
  const ctx = useDateRangePickerController(props);
  return (
    <DateRangePickerContext.Provider value={ctx}>
      <MorphPopover
        open={ctx.open}
        onOpenChange={ctx.setOpen}
        className={cn("max-w-full", children !== undefined && className)}
      >
        {children === undefined ? (
          <DateRangePickerCalendar className={className} />
        ) : (
          children
        )}
        {ctx.single && (
          <span role="status" className="sr-only">
            {ctx.announcement}
          </span>
        )}
      </MorphPopover>
    </DateRangePickerContext.Provider>
  );
}
