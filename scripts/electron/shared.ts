import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import type { BuildOptions } from "esbuild";

/** 项目根目录（scripts/electron/*.ts → 上两级） */
export const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** esbuild 产物目录：主进程 main.cjs + preload.cjs（打包时一并塞进 asar） */
export const ELECTRON_OUT_DIR = path.join(ROOT, "dist-electron");

/** 渲染层构建产物目录（vite build 的输出） */
export const RENDERER_OUT_DIR = path.join(ROOT, "dist");

/**
 * dev 用的端口。
 *
 * 两边都会读它：直接 `bun run dev` 时由 vite.config.ts 用，`bun run dev:electron` 时额外用 `--port` 传给 vite
 * （所以 electron 侧不会跟 vite.config.ts 跑偏）。本机默认端口被占时：
 *
 *   DEV_SERVER_PORT=1600 bun run dev:electron
 */
export const DEV_SERVER_PORT = Number(process.env.DEV_SERVER_PORT ?? 1520);

export const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL ?? `http://localhost:${DEV_SERVER_PORT}`;

/**
 * 主进程与 preload 的 esbuild 配置。
 *
 * 两个入口都输出成 `.cjs`：package.json 是 `"type": "module"`，`.js` 会被当成 ESM，
 * 而 electron 主进程/preload（sandbox: true）走 CJS 最省事。
 */
export function electronBuildOptions(minify: boolean): BuildOptions {
    return {
        entryPoints: [
            { in: path.join(ROOT, "electron/main.ts"), out: "main" },
            { in: path.join(ROOT, "electron/preload.ts"), out: "preload" },
        ],
        outdir: ELECTRON_OUT_DIR,
        outExtension: { ".js": ".cjs" },
        bundle: true,
        platform: "node",
        format: "cjs",
        target: "node22",
        // electron 由运行时提供，不能打进来
        external: ["electron"],
        sourcemap: minify ? false : "inline",
        minify,
        define: {
            "process.env.NODE_ENV": JSON.stringify(minify ? "production" : "development"),
        },
        logLevel: "info",
    };
}
