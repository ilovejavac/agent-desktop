// beUI registry · registry:lib/sounds/delete.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** A short paper crumple that drops away, for removing or trashing an item. */
export const deleteSound = defineSound({
  name: "Delete",
  duration: 0.2,
  room: 0.15,
  build: (v) => {
    // Crackles at random moments, each a little lower and quieter, so every
    // crumple is different.
    for (let i = 0; i < 7; i++) {
      const at = i * 0.016 + Math.random() * 0.012;
      v.click({ freq: 3000 - i * 300, q: 1.2, at, decay: 0.006 + Math.random() * 0.006, gain: 0.7 - i * 0.07 });
    }
    v.noise({ filter: "lowpass", freq: 2200, to: 300, q: 0.7, attack: 0.005, decay: 0.14, gain: 0.5 });
    v.tone({ freq: 240, to: 110, attack: 0.004, decay: 0.12, gain: 0.35 });
  },
});
