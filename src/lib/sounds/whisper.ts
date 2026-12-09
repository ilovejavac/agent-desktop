// beUI registry · registry:lib/sounds/whisper.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** An ultra-soft acoustic puff, for subtle hover hints, tooltips and micro-badges. */
export const whisperSound = defineSound({
  name: "Whisper",
  duration: 0.08,
  vary: 0.03,
  room: 0.06,
  build: (v) => {
    v.noise({ filter: "lowpass", freq: 1100, attack: 0.008, decay: 0.05, gain: 0.25 });
    v.strike({ freq: 480, material: "plastic", decay: 0.025, gain: 0.2 });
  },
});
