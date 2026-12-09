// beUI registry · registry:lib/sounds/pop.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** A rounded bubbly pop sweeping quickly upward, for chips, badges and notifications. */
export const popSound = defineSound({
  name: "Pop",
  duration: 0.06,
  vary: 0.04,
  room: 0.08,
  build: (v) => {
    v.click({ freq: 1800, q: 1, decay: 0.003, gain: 0.3 });
    v.tone({ freq: 220, to: 750, glide: 0.035, decay: 0.04, gain: 0.65 });
  },
});
