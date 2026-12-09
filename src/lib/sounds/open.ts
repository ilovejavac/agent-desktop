// beUI registry · registry:lib/sounds/open.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { defineSound } from "@/lib/sounds/engine.ts";

/** A soft rising whoosh that lands with a light glass touch, for menus, popovers and dialogs opening. */
export const openSound = defineSound({
  name: "Open",
  duration: 0.2,
  room: 0.2,
  build: (v) => {
    v.noise({ freq: 600, to: 2600, q: 1.2, attack: 0.035, decay: 0.11, gain: 0.75 });
    v.noise({ freq: 4500, to: 6000, q: 1, attack: 0.03, decay: 0.07, gain: 0.05 });
    v.strike({ freq: 1320, material: "glass", at: 0.05, decay: 0.07, gain: 0.12 });
  },
});
