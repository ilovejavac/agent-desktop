// beUI registry · registry:components/motion/menu/menu-item-highlight.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { motion } from "motion/react";
import { SPRING_LAYOUT } from "@/lib/ease.ts";
import { cn } from "@/lib/utils.ts";

/** The row shape every menu item shares. Menus add their own gap and states. */
export const MENU_ITEM_CLASS =
  "relative isolate flex w-full select-none items-center rounded-lg px-3 py-1.5 text-left text-sm outline-none";

export interface MenuItemHighlightProps {
  /** Shared by every row of one panel, so the highlight glides between them. */
  layoutId: string;
  tone?: "default" | "destructive";
  reduce: boolean;
  /**
   * Jump instead of gliding: the highlight was moved by the keyboard, where a
   * spring only trails behind fast arrowing.
   */
  instant?: boolean;
}

/** The highlight behind the active row. Render it only inside the active row. */
export function MenuItemHighlight({
  layoutId,
  tone = "default",
  reduce,
  instant = false,
}: MenuItemHighlightProps) {
  return (
    <motion.span
      aria-hidden="true"
      layoutId={layoutId}
      className={cn(
        "absolute inset-0 -z-10 rounded-lg",
        tone === "destructive" ? "bg-destructive/10" : "bg-foreground/[0.07]",
      )}
      transition={reduce || instant ? { duration: 0 } : SPRING_LAYOUT}
    />
  );
}
