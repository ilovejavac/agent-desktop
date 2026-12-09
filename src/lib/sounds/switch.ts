// beUI registry · registry:lib/sounds/switch.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** A tactile hardware rocker switch with a double micro-click, for toggle switches. */
export const switchSound = defineSound({
  name: "Switch",
  duration: 0.07,
  vary: 0.03,
  room: 0.1,
  build: (v) => {
    v.click({ freq: 2600, q: 1.5, decay: 0.004, gain: 0.45 });
    v.strike({ freq: 720, material: "plastic", decay: 0.02, gain: 0.35 });
    v.click({ freq: 3800, q: 1.8, at: 0.022, decay: 0.004, gain: 0.5 });
    v.strike({ freq: 1400, material: "plastic", at: 0.022, decay: 0.03, gain: 0.4 });
  },
});
