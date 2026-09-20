import { fileURLToPath, URL } from "node:url";
import process from "node:process";
import react from "@vitejs/plugin-react";
import UnoCSS from "unocss/vite";
import AutoImport from "unplugin-auto-import/vite";
import Pages from "vite-plugin-pages";
import { defineConfig } from "vite";

const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [
    react(),
    // UnoCSS: config lives in `uno.config.ts`
    UnoCSS(),
    // Auto import: no need to write imports for react / react-router-dom / useHotkeys / invoke
    AutoImport({
      imports: [
        "react",
        "react-router-dom",
        "react-dom",
        {
          "react-hotkeys-hook": [
            "useHotkeys",
            "useHotkeysContext",
            "useRecordHotkeys",
            "isHotkeyPressed",
          ],
        },
        {
          "@tauri-apps/api/core": ["invoke"],
        },
        {
          // Motion（原 framer-motion）：motion.div / <AnimatePresence> / <MotionConfig>
          "motion/react": ["motion", "AnimatePresence", "MotionConfig"],
        },
        {
          // dayjs 是默认导出，绑定成全局 `dayjs`（需要 datejs 插件时自行 extend）
          dayjs: [["default", "dayjs"]],
        },
      ],
      dts: "src/auto-imports.d.ts",
      viteOptimizeDeps: true,
    }),
    // File based routing: every file in `src/pages` becomes a route
    Pages({
      dirs: "src/pages",
      resolver: "react",
    }),
  ],

  resolve: {
    alias: {
      // `@/xxx` -> `src/xxx`
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1520,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1521,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
