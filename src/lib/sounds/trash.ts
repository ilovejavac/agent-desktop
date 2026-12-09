// beUI registry · registry:lib/sounds/trash.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** A hollow wooden-metallic drop with a short textured rustle, for discarding an item. */
export const trashSound = defineSound({
  name: "Trash",
  duration: 0.18,
  room: 0.15,
  build: (v) => {
    v.click({ freq: 1800, q: 1, decay: 0.006, gain: 0.35 });
    v.noise({ filter: "bandpass", freq: 1200, to: 400, decay: 0.08, gain: 0.4 });
    v.strike({ freq: 320, material: "wood", bend: 1.3, decay: 0.09, gain: 0.6 });
    v.strike({ freq: 140, material: "metal", at: 0.03, decay: 0.06, gain: 0.3 });
  },
});
