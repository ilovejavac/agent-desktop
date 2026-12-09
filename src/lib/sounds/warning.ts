// beUI registry · registry:lib/sounds/warning.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** Two even taps on a small glass block, for a heads-up that needs a look. */
export const warningSound = defineSound({
  name: "Warning",
  duration: 0.3,
  room: 0.18,
  build: (v) => {
    for (const at of [0, 0.12]) {
      v.click({ freq: 2200, q: 1.4, at, decay: 0.004, gain: 0.22 });
      v.strike({ freq: 740, material: "glass", at, decay: 0.1, gain: 0.45 });
    }
  },
});
