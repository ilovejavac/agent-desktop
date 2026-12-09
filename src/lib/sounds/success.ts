// beUI registry · registry:lib/sounds/success.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** Two soft mallet notes on a wooden bar, rising a fifth, for a saved or completed action. */
export const successSound = defineSound({
  name: "Success",
  duration: 0.5,
  room: 0.25,
  build: (v) => {
    v.click({ freq: 2500, q: 1, decay: 0.004, gain: 0.18 });
    v.strike({ freq: 1047, material: "mallet", decay: 0.28, gain: 0.5 });
    v.click({ freq: 2500, q: 1, at: 0.085, decay: 0.004, gain: 0.18 });
    v.strike({ freq: 1568, material: "mallet", at: 0.085, decay: 0.38, gain: 0.5 });
  },
});
