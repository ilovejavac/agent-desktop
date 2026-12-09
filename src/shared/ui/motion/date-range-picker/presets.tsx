// beUI registry · registry:components/motion/date-range-picker/presets.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils.ts";
import { useDateRangePickerContext } from "@/shared/ui/motion/date-range-picker/context.ts";
import { DateRangePickerPreset } from "@/shared/ui/motion/date-range-picker/preset.tsx";

export type DateRangePickerPresetsProps = ComponentPropsWithoutRef<"div">;
export function DateRangePickerPresets({
  children,
  className,
  ...props
}: DateRangePickerPresetsProps) {
  const ctx = useDateRangePickerContext("DateRangePickerPresets");
  if (children === undefined && ctx.presets.length === 0) return null;
  return (
    <div
      {...props}
      className={cn("mt-2.5 flex flex-wrap justify-center gap-1.5", className)}
    >
      {children === undefined
        ? ctx.presets.map((preset) => (
            <DateRangePickerPreset
              key={preset.label}
              value={preset.value}
              label={preset.label}
            >
              {preset.label}
            </DateRangePickerPreset>
          ))
        : children}
    </div>
  );
}
