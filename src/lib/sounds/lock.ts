// beUI registry · registry:lib/sounds/lock.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A solid mechanical latch engaging with a tumbler click and deep lock body thump. */
export const lockSound = defineSound({
  name: "Lock",
  duration: 0.12,
  room: 0.14,
  build: (v) => {
    v.click({ freq: 3400, q: 1.8, decay: 0.004, gain: 0.45 });
    v.strike({ freq: 1950, material: "metal", decay: 0.03, gain: 0.5 });
    v.strike({ freq: 160, material: "wood", bend: 1.3, decay: 0.06, gain: 0.7 });
  },
});
