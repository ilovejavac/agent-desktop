// beUI registry · registry:components/motion/date-range-picker/footer.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils.ts";
import { DateRangePickerClear } from "@/shared/ui/motion/date-range-picker/clear.tsx";
import { DateRangePickerPresets } from "@/shared/ui/motion/date-range-picker/presets.tsx";
import { DateRangePickerSelection } from "@/shared/ui/motion/date-range-picker/selection.tsx";

export type DateRangePickerFooterProps = ComponentPropsWithoutRef<"div">;
export function DateRangePickerFooter({
  children,
  className,
  ...props
}: DateRangePickerFooterProps) {
  return (
    <div
      {...props}
      className={cn("mt-2.5 border-t border-border pt-2.5", className)}
    >
      {children === undefined ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <DateRangePickerSelection />
            <DateRangePickerClear className="ms-auto" />
          </div>
          <DateRangePickerPresets />
        </>
      ) : (
        children
      )}
    </div>
  );
}
