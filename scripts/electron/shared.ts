import path from "node:path";
import process from "node:process";
import type { BuildOptions, Plugin } from "esbuild";

import { ipcModulesPlugin } from "./ipc-plugin.ts";
import { ELECTRON_OUT_DIR, ROOT } from "./paths.ts";
// 路径常量搬到 ./paths.ts（避免 shared → ipc-plugin → ipc-scan → shared 的循环 import），
// 这里原样再导出，外部引用路径不需要改。
export { ROOT } from "./paths.ts";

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
 *
 * @param extraPlugins 额外插件。dev 脚本的 watch 插件必须从这里传进来 ——
 *                     直接在返回值上覆盖 plugins 会把 ipcModulesPlugin 挤掉。
 */
export function electronBuildOptions(minify: boolean, extraPlugins: Plugin[] = []): BuildOptions {
    return {
        // service/**\/*.{main,worker}.ts 的自动扫描（esbuild 没有 import.meta.glob，用插件实现）
        plugins: [ipcModulesPlugin(), ...extraPlugins],
        // `~/xxx` -> 项目根目录的 xxx。必须和 tsconfig.json 的 paths、
        // vite.config.ts 的 resolve.alias 保持一致 —— 主进程由 esbuild 解析，
        // 只配 tsconfig 是没用的。
        alias: { "~": ROOT },
        entryPoints: [
            { in: path.join(ROOT, "electron/main.ts"), out: "main" },
            { in: path.join(ROOT, "electron/preload.ts"), out: "preload" },
            { in: path.join(ROOT, 'electron/thread/utility.ts'), out: 'thread-utility' },
            { in: path.join(ROOT, 'electron/thread/worker.ts'), out: 'thread-worker' },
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
