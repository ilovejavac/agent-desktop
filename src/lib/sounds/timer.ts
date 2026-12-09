// beUI registry · registry:lib/sounds/timer.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** A dry hollow woodblock pulse, for countdown timers, metronomes and turn-counters. */
export const timerSound = defineSound({
  name: "Timer",
  duration: 0.06,
  room: 0,
  build: (v) => {
    v.click({ freq: 3600, q: 2, decay: 0.003, gain: 0.5 });
    v.strike({ freq: 780, material: "wood", bend: 1.15, decay: 0.03, gain: 0.65 });
  },
});
