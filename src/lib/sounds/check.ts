// beUI registry · registry:lib/sounds/check.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A crisp tactile stroke and warm upward acoustic knock, for checking off a task. */
export const checkSound = defineSound({
  name: "Check",
  duration: 0.12,
  vary: 0.03,
  room: 0.1,
  build: (v) => {
    v.click({ freq: 3200, q: 1.6, decay: 0.004, gain: 0.45 });
    v.strike({ freq: 520, material: "wood", decay: 0.04, gain: 0.5 });
    v.click({ freq: 4800, q: 1.8, at: 0.04, decay: 0.003, gain: 0.4 });
    v.strike({ freq: 980, material: "mallet", at: 0.04, decay: 0.06, gain: 0.55 });
  },
});
