// beUI registry · registry:lib/sounds/camera.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { defineSound } from "@/lib/sounds/engine.ts";

/** A two-stroke camera shutter: an initial mirror-flip click and a second curtain strike. */
export const cameraSound = defineSound({
  name: "Camera",
  duration: 0.12,
  vary: 0.03,
  room: 0.15,
  build: (v) => {
    v.click({ freq: 2800, q: 1.4, decay: 0.005, gain: 0.5 });
    v.strike({ freq: 320, material: "plastic", decay: 0.02, gain: 0.35 });
    v.click({ freq: 1600, q: 1.2, at: 0.038, decay: 0.008, gain: 0.65 });
    v.strike({ freq: 850, material: "metal", at: 0.038, decay: 0.045, gain: 0.45 });
  },
});
