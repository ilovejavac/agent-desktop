// beUI registry · registry:lib/sounds/bell.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A resonant brass bell chime with rich natural partials, for alarms, timers and reminders. */
export const bellSound = defineSound({
  name: "Bell",
  duration: 0.5,
  room: 0.32,
  build: (v) => {
    v.click({ freq: 3800, q: 1.4, decay: 0.003, gain: 0.18 });
    v.strike({ freq: 659.25, material: "bell", bend: 1.003, decay: 0.45, gain: 0.5 });
    v.tone({ freq: 1318.5, decay: 0.3, gain: 0.25 });
    v.tone({ freq: 1977.75, decay: 0.18, gain: 0.12 });
  },
});
