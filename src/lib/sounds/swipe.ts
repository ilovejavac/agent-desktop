// beUI registry · registry:lib/sounds/swipe.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** An airy whoosh with subtle friction contact, for gesture swipes, carousels and page turns. */
export const swipeSound = defineSound({
  name: "Swipe",
  duration: 0.12,
  vary: 0.04,
  room: 0.1,
  build: (v) => {
    v.noise({ filter: "bandpass", freq: 1600, to: 600, q: 0.8, decay: 0.1, gain: 0.45 });
    v.tone({ freq: 380, to: 160, attack: 0.005, decay: 0.08, gain: 0.25 });
  },
});
