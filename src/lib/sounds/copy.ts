// beUI registry · registry:lib/sounds/copy.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** Two quick rising glass ticks, like a small duplicate, for copying to the clipboard. */
export const copySound = defineSound({
  name: "Copy",
  duration: 0.1,
  room: 0.1,
  build: (v) => {
    v.click({ freq: 4200, q: 2, decay: 0.003, gain: 0.3 });
    v.strike({ freq: 1900, material: "glass", decay: 0.03, gain: 0.4 });
    v.click({ freq: 5000, q: 2, at: 0.055, decay: 0.003, gain: 0.3 });
    v.strike({ freq: 2500, material: "glass", at: 0.055, decay: 0.035, gain: 0.4 });
  },
});
