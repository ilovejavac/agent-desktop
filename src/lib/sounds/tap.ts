// beUI registry · registry:lib/sounds/tap.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** A fingertip on glass: a crisp contact, a small glass ring and a soft knock under it. */
export const tapSound = defineSound({
  name: "Tap",
  duration: 0.08,
  vary: 0.04,
  room: 0.1,
  build: (v) => {
    v.click({ freq: 3600, q: 1.6, decay: 0.004, gain: 0.55 });
    v.strike({ freq: 2150, material: "glass", decay: 0.04, gain: 0.32 });
    v.strike({ freq: 210, material: "wood", bend: 1.25, decay: 0.03, gain: 0.45 });
  },
});
