// beUI registry · registry:lib/sounds/disconnect.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A gentle downward release pop, for unlinking accounts or disconnecting devices. */
export const disconnectSound = defineSound({
  name: "Disconnect",
  duration: 0.18,
  room: 0.14,
  build: (v) => {
    v.click({ freq: 3200, q: 1.4, decay: 0.004, gain: 0.35 });
    v.strike({ freq: 660, material: "plastic", decay: 0.05, gain: 0.45 });
    v.click({ freq: 1800, q: 1.2, at: 0.05, decay: 0.005, gain: 0.3 });
    v.strike({ freq: 330, material: "wood", at: 0.05, decay: 0.08, gain: 0.5 });
  },
});
