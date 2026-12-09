// beUI registry · registry:lib/sounds/lift.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A soft lift click with rising resonance, for picking up or starting to drag an item. */
export const liftSound = defineSound({
  name: "Lift",
  duration: 0.1,
  vary: 0.03,
  room: 0.08,
  build: (v) => {
    v.click({ freq: 2400, q: 1.2, decay: 0.004, gain: 0.35 });
    v.strike({ freq: 160, material: "wood", bend: 1.25, decay: 0.05, gain: 0.5 });
    v.tone({ freq: 180, to: 340, attack: 0.005, decay: 0.06, gain: 0.25 });
  },
});
