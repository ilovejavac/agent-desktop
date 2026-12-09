// beUI registry · registry:lib/sounds/send.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** An upward airy whoosh with a clean release tap, for sending messages and emails. */
export const sendSound = defineSound({
  name: "Send",
  duration: 0.18,
  room: 0.15,
  build: (v) => {
    v.noise({ filter: "bandpass", freq: 800, to: 2800, q: 1, decay: 0.12, gain: 0.5 });
    v.tone({ freq: 440, to: 1200, attack: 0.01, decay: 0.1, gain: 0.35 });
    v.click({ freq: 3800, q: 1.5, at: 0.09, decay: 0.004, gain: 0.25 });
  },
});
