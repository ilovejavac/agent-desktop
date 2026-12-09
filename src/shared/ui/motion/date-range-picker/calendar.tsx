// beUI registry · registry:components/motion/date-range-picker/calendar.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils.ts";
import { useDateRangePickerContext } from "@/shared/ui/motion/date-range-picker/context.ts";
import { parse } from "@/shared/ui/motion/date-range-picker/date-utils.ts";
import { DateRangePickerFooter } from "@/shared/ui/motion/date-range-picker/footer.tsx";
import { DateRangePickerGrid } from "@/shared/ui/motion/date-range-picker/grid.tsx";
import { DateRangePickerHeader } from "@/shared/ui/motion/date-range-picker/header.tsx";
import { DateRangePickerSummary } from "@/shared/ui/motion/date-range-picker/summary.tsx";

export interface DateRangePickerCalendarProps
  extends ComponentPropsWithoutRef<"section"> {
  /** Show the selected range summary above the default layout. Default: the root's showSummary. */
  showSummary?: boolean;
}

/** Calendar surface; arrange or omit its summary, header, grid and footer. */
export function DateRangePickerCalendar({
  children,
  className,
  showSummary,
  ...props
}: DateRangePickerCalendarProps) {
  const ctx = useDateRangePickerContext("DateRangePickerCalendar");
  return (
    <section
      {...props}
      aria-label={props["aria-label"] ?? ctx.label}
      className={cn(
        "w-80 max-w-full rounded-2xl border border-border bg-background p-3.5",
        className,
      )}
    >
      <h3 id={ctx.heading} aria-live="polite" className="sr-only">
        {ctx.monthFormat.format(parse(ctx.month))}
      </h3>
      {children === undefined ? (
        <>
          {(showSummary ?? ctx.showSummary) && <DateRangePickerSummary />}
          <DateRangePickerHeader />
          <DateRangePickerGrid />
          <DateRangePickerFooter />
        </>
      ) : (
        children
      )}
      <p id={ctx.help} className="sr-only">
        {ctx.t("help")}
      </p>
      {!ctx.single && (
        <span role="status" className="sr-only">
          {ctx.announcement}
        </span>
      )}
    </section>
  );
}
