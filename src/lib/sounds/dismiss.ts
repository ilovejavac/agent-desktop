// beUI registry · registry:lib/sounds/dismiss.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A quick airy flick that drops away, for dismissing toasts and notifications. */
export const dismissSound = defineSound({
  name: "Dismiss",
  duration: 0.14,
  room: 0.1,
  build: (v) => {
    v.noise({ filter: "bandpass", freq: 2200, to: 500, q: 0.9, decay: 0.09, gain: 0.5 });
    v.tone({ freq: 620, to: 180, decay: 0.08, gain: 0.3 });
  },
});
