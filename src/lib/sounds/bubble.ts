// beUI registry · registry:lib/sounds/bubble.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A rounded liquid droplet pop, for incoming chat bubbles, reactions and comments. */
export const bubbleSound = defineSound({
  name: "Bubble",
  duration: 0.07,
  vary: 0.04,
  room: 0.1,
  build: (v) => {
    v.click({ freq: 1600, q: 1.2, decay: 0.003, gain: 0.25 });
    v.tone({ freq: 420, to: 1650, glide: 0.045, decay: 0.055, gain: 0.65 });
  },
});
