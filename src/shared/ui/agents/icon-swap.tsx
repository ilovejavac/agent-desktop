// beUI registry · registry:components/agents/icon-swap.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { SPRING_SWAP } from "@/lib/ease.ts";
import { cn } from "@/lib/utils.ts";

export interface IconSwapProps {
  /** Changes whenever the icon should change (copy → copied, running → done). */
  id: string;
  children: ReactNode;
  className?: string;
}

/**
 * Crossfades one status icon into the next with a little scale and a 2px
 * blur, so the change reads as one icon morphing rather than two crossing.
 * Reduced motion keeps the fade and drops the scale.
 */
export function IconSwap({ id, children, className }: IconSwapProps) {
  const reduce = useReducedMotion() ?? false;
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={id}
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, filter: "blur(2px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, filter: "blur(2px)" }}
        transition={reduce ? { duration: 0.12 } : SPRING_SWAP}
        className={cn("grid place-items-center", className)}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}
