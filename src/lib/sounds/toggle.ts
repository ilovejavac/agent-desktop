// beUI registry · registry:lib/sounds/toggle.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

// A real switch clicks twice: a light pre-click as it starts to travel, then
// the snap as it lands. On goes low to high and lands on a higher body; off
// is the mirror, so the two are easy to tell apart.

/** A two-stage snap rising into place, for switching something on. */
export const toggleOnSound = defineSound({
  name: "Toggle on",
  duration: 0.1,
  room: 0.1,
  build: (v) => {
    v.click({ freq: 2000, q: 1.5, decay: 0.004, gain: 0.22 });
    v.click({ freq: 3800, q: 2, at: 0.024, decay: 0.005, gain: 0.5 });
    v.strike({ freq: 980, material: "plastic", bend: 1.05, at: 0.024, decay: 0.045, gain: 0.5 });
    v.strike({ freq: 190, material: "wood", bend: 1.3, at: 0.024, decay: 0.03, gain: 0.35 });
  },
});

/** The same snap falling into place, for switching something off. */
export const toggleOffSound = defineSound({
  name: "Toggle off",
  duration: 0.1,
  room: 0.1,
  build: (v) => {
    v.click({ freq: 3800, q: 2, decay: 0.004, gain: 0.22 });
    v.click({ freq: 2000, q: 1.5, at: 0.024, decay: 0.005, gain: 0.5 });
    v.strike({ freq: 640, material: "plastic", bend: 1.05, at: 0.024, decay: 0.045, gain: 0.5 });
    v.strike({ freq: 160, material: "wood", bend: 1.3, at: 0.024, decay: 0.03, gain: 0.35 });
  },
});
