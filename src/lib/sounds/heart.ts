// beUI registry · registry:lib/sounds/heart.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A warm two-beat acoustic pulse, for likes, favorites and bookmark interactions. */
export const heartSound = defineSound({
  name: "Heart",
  duration: 0.3,
  room: 0.18,
  build: (v) => {
    v.click({ freq: 600, q: 0.8, decay: 0.008, gain: 0.3 });
    v.strike({ freq: 72, material: "wood", decay: 0.08, gain: 0.75 });
    v.click({ freq: 700, q: 0.8, at: 0.08, decay: 0.008, gain: 0.3 });
    v.strike({ freq: 88, material: "wood", at: 0.08, decay: 0.1, gain: 0.7 });
  },
});
