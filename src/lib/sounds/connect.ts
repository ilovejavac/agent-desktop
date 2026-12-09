// beUI registry · registry:lib/sounds/connect.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A positive two-step connection chord, for connecting integrations, wallets and devices. */
export const connectSound = defineSound({
  name: "Connect",
  duration: 0.25,
  room: 0.18,
  build: (v) => {
    v.click({ freq: 2200, q: 1.5, decay: 0.004, gain: 0.3 });
    v.tone({ freq: 440, attack: 0.005, decay: 0.08, gain: 0.4 });
    v.click({ freq: 3600, q: 1.8, at: 0.06, decay: 0.003, gain: 0.35 });
    v.strike({ freq: 880, material: "metal", at: 0.06, decay: 0.16, gain: 0.5 });
  },
});
