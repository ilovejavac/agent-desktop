// beUI registry · registry:components/motion/date-range-picker/calendar-presence.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
import { useIsPresent } from "motion/react";
import type { ReactNode } from "react";

// The departing month's grid must leave the tab order as soon as exit begins.
export function CalendarPresence({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  return <div inert={!present}>{children}</div>;
}
