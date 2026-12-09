// beUI registry · registry:components/motion/date-range-picker/preset.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils.ts";
import { useDateRangePickerContext } from "@/shared/ui/motion/date-range-picker/context.ts";
import type { DateRange } from "@/shared/ui/motion/date-range-picker/types.ts";

export interface DateRangePickerPresetProps
  extends Omit<ComponentPropsWithRef<"button">, "value"> {
  /** Range selected when this preset is pressed. */
  value: DateRange;
  /** Accessible preset name and selection announcement. */
  label: string;
}
export function DateRangePickerPreset({
  value,
  label,
  children,
  className,
  disabled,
  onClick,
  ...props
}: DateRangePickerPresetProps) {
  const ctx = useDateRangePickerContext("DateRangePickerPreset");
  const selected =
    ctx.value?.from === value.from &&
    (ctx.single || ctx.value?.to === value.to);
  return (
    <button
      {...props}
      type="button"
      aria-label={label}
      aria-pressed={selected}
      disabled={disabled || !ctx.rangeAvailable(value)}
      className={cn(
        "rounded-full px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
        selected
          ? "bg-primary text-primary-foreground"
          : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
        className,
      )}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) ctx.selectPreset(value, label);
      }}
    >
      {children ?? label}
    </button>
  );
}
