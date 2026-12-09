// beUI registry · registry:lib/sounds/collapse.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** An inward folding tone settling into a soft tap, for collapsing panels and closing drawers. */
export const collapseSound = defineSound({
  name: "Collapse",
  duration: 0.13,
  room: 0.14,
  build: (v) => {
    v.noise({ filter: "lowpass", freq: 1200, to: 350, attack: 0.008, decay: 0.09, gain: 0.4 });
    v.tone({ freq: 520, to: 200, decay: 0.08, gain: 0.28 });
    v.click({ freq: 1400, q: 1.2, at: 0.065, decay: 0.005, gain: 0.25 });
    v.strike({ freq: 220, material: "wood", at: 0.065, decay: 0.04, gain: 0.35 });
  },
});
