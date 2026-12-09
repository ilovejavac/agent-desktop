// beUI registry · registry:components/motion/date-range-picker/context.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { createContext, useContext } from "react";
import type { useDateRangePickerController } from "@/shared/ui/motion/date-range-picker/use-date-range-picker.ts";

type DateRangePickerContextValue = ReturnType<
  typeof useDateRangePickerController
>;
export const DateRangePickerContext =
  createContext<DateRangePickerContextValue | null>(null);
export function useDateRangePickerContext(part: string) {
  const context = useContext(DateRangePickerContext);
  if (!context) throw new Error(`${part} must be used within DateRangePicker`);
  return context;
}
