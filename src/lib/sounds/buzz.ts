// beUI registry · registry:lib/sounds/buzz.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A short low haptic buzz, for rejected input, validation errors or boundary collisions. */
export const buzzSound = defineSound({
  name: "Buzz",
  duration: 0.09,
  room: 0.05,
  build: (v) => {
    v.tone({ type: "sawtooth", freq: 125, attack: 0.004, decay: 0.075, gain: 0.35 });
    v.strike({ freq: 95, material: "wood", decay: 0.07, gain: 0.4 });
  },
});
