// beUI registry · registry:lib/sounds/snap.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A sharp mechanical latch click, for magnets, grid snapping and docking into place. */
export const snapSound = defineSound({
  name: "Snap",
  duration: 0.05,
  vary: 0.02,
  room: 0.08,
  build: (v) => {
    v.click({ freq: 4200, q: 2, decay: 0.003, gain: 0.55 });
    v.strike({ freq: 1200, material: "plastic", decay: 0.025, gain: 0.4 });
    v.strike({ freq: 320, material: "wood", bend: 1.2, decay: 0.03, gain: 0.45 });
  },
});
