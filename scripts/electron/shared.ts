import path from 'node:path';
import process from 'node:process';
import type { BuildOptions, Plugin } from 'esbuild';

import { ipcModulesPlugin } from './ipc-plugin.ts';
import { ELECTRON_OUT_DIR, ROOT } from './paths.ts';
// 路径常量搬到 ./paths.ts（避免 shared → ipc-plugin → ipc-scan → shared 的循环 import），
// 这里原样再导出，外部引用路径不需要改。
export { ROOT } from './paths.ts';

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

/** Base esbuild settings shared by the Electron entrypoints. */
function baseBuildOptions(minify: boolean, extraPlugins: Plugin[]): BuildOptions {
    return {
        plugins: [ipcModulesPlugin(), ...extraPlugins],
        alias: { '~': ROOT },
        outdir: ELECTRON_OUT_DIR,
        bundle: true,
        platform: 'node',
        target: 'node22',
        external: ['electron'],
        sourcemap: minify ? false : 'inline',
        minify,
        define: {
            'process.env.NODE_ENV': JSON.stringify(minify ? 'production' : 'development'),
        },
        logLevel: 'info',
    };
}

/**
 * Main, preload, and the Electron utility-process entrypoint.
 *
 * These outputs stay CJS. Package.json is `"type": "module"`, so `.js` would
 * otherwise be interpreted as ESM; the sandboxed preload is simplest as CJS.
 *
 * @param extraPlugins 额外插件。dev 脚本的 watch 插件必须从这里传进来 ——
 *                     直接在返回值上覆盖 plugins 会把 ipcModulesPlugin 挤掉。
 */
export function electronBuildOptions(minify: boolean, extraPlugins: Plugin[] = []): BuildOptions {
    return {
        ...baseBuildOptions(minify, extraPlugins),
        // service/**\/*.{main,worker}.ts 的自动扫描（esbuild 没有 import.meta.glob，用插件实现）
        entryPoints: [
            { in: path.join(ROOT, 'electron/main.ts'), out: 'main' },
            { in: path.join(ROOT, 'electron/preload.ts'), out: 'preload' },
            { in: path.join(ROOT, 'electron/thread/utility.ts'), out: 'thread-utility' },
        ],
        outExtension: { '.js': '.cjs' },
        format: 'cjs',
    };
}

/**
 * Bun pool and worker bundles. The agent SDK resolves its own files and native
 * assets relative to its installed package, outside the Electron bundle.
 */
export function electronWorkerBuildOptions(minify: boolean, extraPlugins: Plugin[] = []): BuildOptions {
    return {
        ...baseBuildOptions(minify, extraPlugins),
        entryPoints: [
            { in: path.join(ROOT, 'electron/thread/pool-entry.ts'), out: 'thread-pool' },
            { in: path.join(ROOT, 'electron/thread/worker.ts'), out: 'thread-worker' },
        ],
        external: ['electron', '@centlu/agent-core', 'bun:sqlite'],
        outExtension: { '.js': '.mjs' },
        format: 'esm',
        banner: {
            js: 'import { createRequire as __waliCreateRequire } from "node:module"; const require = __waliCreateRequire(import.meta.url);',
        },
    };
}
