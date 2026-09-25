// beUI registry · thinking-shimmer · https://beui.dev/r/thinking-shimmer.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TextShimmer } from "@/shared/ui/motion/text-shimmer.tsx";
import { cn } from "@/lib/utils.ts";

export interface ThinkingShimmerProps {
  /** Loading message shown to the user. */
  children?: ReactNode;
  /** Seconds taken for one shimmer pass. */
  duration?: number;
  className?: string;
}

export function ThinkingShimmer({
  children,
  duration = 1.8,
  className,
}: ThinkingShimmerProps) {
  const { t } = useTranslation();

  return (
    <TextShimmer
      as="span"
      duration={duration}
      className={cn("font-medium", className)}
    >
      {children ?? t("beui.thinkingShimmer.default")}
    </TextShimmer>
  );
}
