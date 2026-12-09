// beUI registry · registry:lib/sounds/ping.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A pure high crystalline bell ring, for mentions, badges and live activity alerts. */
export const pingSound = defineSound({
  name: "Ping",
  duration: 0.35,
  room: 0.25,
  build: (v) => {
    v.click({ freq: 6000, q: 2, decay: 0.002, gain: 0.2 });
    v.strike({ freq: 2349, material: "bell", decay: 0.3, gain: 0.45 });
    v.tone({ freq: 4698, decay: 0.15, gain: 0.15 });
  },
});
