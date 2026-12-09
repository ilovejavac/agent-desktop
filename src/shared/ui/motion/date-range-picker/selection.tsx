// beUI registry · registry:components/motion/date-range-picker/selection.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils.ts";
import { useDateRangePickerContext } from "@/shared/ui/motion/date-range-picker/context.ts";

export type DateRangePickerSelectionProps = ComponentPropsWithoutRef<"p">;
export function DateRangePickerSelection({
  children,
  className,
  ...props
}: DateRangePickerSelectionProps) {
  const { value, dayCount, single, t } = useDateRangePickerContext(
    "DateRangePickerSelection",
  );
  if (single && children == null) return null;
  return (
    <p {...props} className={cn("text-xs text-muted-foreground", className)}>
      {children ??
        (dayCount
          ? t(dayCount === 1 ? "daySelected" : "daysSelected", {
              count: dayCount,
            })
          : value
            ? t("chooseEndDate")
            : t("chooseStartDate"))}
    </p>
  );
}
