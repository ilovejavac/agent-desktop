// beUI registry · registry:lib/sounds/unlock.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** Two quick rising metal clicks, like a mechanical tumbler releasing, for unlocking. */
export const unlockSound = defineSound({
  name: "Unlock",
  duration: 0.14,
  room: 0.12,
  build: (v) => {
    v.click({ freq: 2200, q: 1.6, at: 0.01, decay: 0.004, gain: 0.4 });
    v.strike({ freq: 1800, material: "metal", at: 0.01, decay: 0.025, gain: 0.35 });
    v.click({ freq: 3600, q: 2, at: 0.032, decay: 0.004, gain: 0.5 });
    v.strike({ freq: 2400, material: "metal", at: 0.032, decay: 0.035, gain: 0.45 });
  },
});
