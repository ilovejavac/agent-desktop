// beUI registry · registry:lib/sounds/expand.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A gentle blooming whoosh opening outward, for expanding accordions, cards and sheets. */
export const expandSound = defineSound({
  name: "Expand",
  duration: 0.15,
  room: 0.15,
  build: (v) => {
    v.noise({ filter: "lowpass", freq: 400, to: 1400, attack: 0.02, decay: 0.11, gain: 0.4 });
    v.tone({ freq: 220, to: 520, attack: 0.015, decay: 0.12, gain: 0.3 });
  },
});
