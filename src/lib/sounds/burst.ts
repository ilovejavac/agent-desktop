// beUI registry · registry:lib/sounds/burst.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A celebratory triple-pop sparkle, for rewards, confetti celebrations and level-ups. */
export const burstSound = defineSound({
  name: "Burst",
  duration: 0.28,
  room: 0.25,
  build: (v) => {
    for (const [at, freq, gain] of [
      [0.0, 750, 0.4],
      [0.035, 1150, 0.45],
      [0.07, 1650, 0.5],
    ] as const) {
      v.click({ freq: 3500, q: 1.5, at, decay: 0.003, gain: 0.18 });
      v.strike({ freq, material: "mallet", at, decay: 0.14, gain });
    }
  },
});
