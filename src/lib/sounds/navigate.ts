// beUI registry · registry:lib/sounds/navigate.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A quick airy slide, like a page passing under a hand, for moving between pages, steps or slides. */
export const navigateSound = defineSound({
  name: "Navigate",
  duration: 0.1,
  vary: 0.03,
  room: 0.15,
  build: (v) => {
    v.noise({ freq: 1000, to: 3600, q: 0.7, attack: 0.025, decay: 0.06, gain: 0.55 });
    v.noise({ freq: 5500, q: 1, attack: 0.02, decay: 0.04, gain: 0.04 });
    v.click({ freq: 2400, q: 1.2, at: 0.055, decay: 0.004, gain: 0.08 });
  },
});
