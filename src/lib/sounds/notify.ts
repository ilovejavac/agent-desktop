// beUI registry · registry:lib/sounds/notify.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** A small struck bell with a slow shimmer, for a new message or toast. */
export const notifySound = defineSound({
  name: "Notify",
  duration: 0.55,
  room: 0.3,
  build: (v) => {
    v.click({ freq: 5000, q: 1.5, decay: 0.003, gain: 0.16 });
    v.strike({ freq: 1568, material: "bell", bend: 1.004, decay: 0.48, gain: 0.42 });
    // A twin 5 Hz sharp beats against it: the shimmer of a real bell.
    v.tone({ freq: 1573, decay: 0.45, gain: 0.2 });
  },
});
