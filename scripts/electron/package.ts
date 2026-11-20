import process from 'node:process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build as electronBuilderBuild, type Configuration } from 'electron-builder';
import { build as esbuild } from 'esbuild';

import { electronBuildOptions, electronWorkerBuildOptions, ROOT } from './shared';
import { stageThreadRuntime } from './thread-runtime.ts';

/**
 * 桌面端出包：esbuild 打包 main + preload（minify）→ electron-builder 打成 dmg / nsis / AppImage。
 *
 * 渲染层产物由 `bun run build`（tsc + vite build）生成，package.json 的
 * `build:electron` 已经把两步串起来了。
 *
 *   bun run build:electron          # 出当前平台的安装包
 *   bun run build:electron -- --dir # 只出解包目录（release/mac-arm64/*.app），跳过 dmg，快很多
 */

const dirOnly = process.argv.includes('--dir');

const config: Configuration = {
    appId: 'org.monorepo.wali',
    productName: 'wali-client',
    directories: {
        // 产物目录（相对项目根）
        output: 'release',
        // 图标从这里找：electron/resources/{icon.icns,icon.ico,icon.png}
        buildResources: 'electron/resources',
    },
    // 只打渲染层产物 + 主进程产物。
    // 主进程/preload 已被 esbuild bundle、渲染层已被 vite bundle，运行时不需要 node_modules，
    // 但 electron-builder 默认会把 package.json 的 production 依赖全塞进来（这个项目里
    // 就是 react/shiki/lucide 这些已经打进 dist 的东西，白增 100MB+），所以要显式排除。
    files: ['dist/**/*', 'dist-electron/*.cjs', 'package.json', '!**/node_modules/**/*'],
    asar: true,
    asarUnpack: ['dist-electron/thread-utility.cjs'],
    // SQLite 使用 Electron 内置的 node:sqlite，没有需要 electron-rebuild 的第三方原生依赖
    npmRebuild: false,
    mac: {
        target: ['dmg', 'zip'],
        category: 'public.app-category.productivity',
    },
    win: {
        target: ['nsis'],
    },
    linux: {
        target: ['AppImage'],
        category: 'Utility',
    },
};

async function main(): Promise<void> {
    console.log('[electron:package] 打包主进程 / preload …');
    fs.rmSync(path.join(ROOT, 'dist-electron/thread-worker.cjs'), { force: true });
    await Promise.all([esbuild(electronBuildOptions(true)), esbuild(electronWorkerBuildOptions(true))]);

    const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-thread-runtime-'));
    try {
        stageThreadRuntime(runtime, path.join(ROOT, 'dist-electron'));
        console.log(`[electron:package] electron-builder${dirOnly ? '（--dir，不出安装包）' : ''} …`);
        await electronBuilderBuild({
            dir: dirOnly,
            projectDir: ROOT,
            config: {
                ...config,
                extraResources: [
                    { from: 'electron/resources/icon.png', to: 'tray.png' },
                    { from: runtime, to: 'thread-runtime' },
                    { from: path.join(runtime, 'node_modules'), to: 'thread-runtime/node_modules' },
                ],
            },
        });
    } finally {
        fs.rmSync(runtime, { recursive: true, force: true });
    }

    console.log(`[electron:package] 完成，产物在 ${ROOT}/release`);
}

main().catch((error: unknown) => {
    console.error('[electron:package] 失败:', error);
    process.exit(1);
});
