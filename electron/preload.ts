import { contextBridge, ipcRenderer } from "electron";

import type { AppInfo } from "./types.ts";

/**
 * Preload：把主进程能力以 `window.desktop` 暴露给渲染进程。
 *
 * 约束：
 *   - 通道走白名单，渲染层拿不到任意的 ipcRenderer（不用 `@tauri-apps/api` 的 invoke 那种全开放口子）。
 *   - 只暴露方法，不暴露 ipcRenderer / require / process 本体。
 *   - 该文件被 esbuild 打成 CJS（dist-electron/preload.cjs），并运行在 sandbox: true 下，
 *     所以只能用 electron 模块与少量进程信息，不能用 node:fs 等。
 *
 * 新增通道时同步 electron/main.ts 的 registerIpcHandlers 与 src/vite-env.d.ts 的 DesktopBridge。
 */

const CHANNELS = ["app:ping", "app:info", "shell:open-external"] as const;

type Channel = (typeof CHANNELS)[number];

function invoke<T>(channel: Channel, ...args: unknown[]): Promise<T> {
    if (!CHANNELS.includes(channel)) {
        return Promise.reject(new Error(`[preload] 未授权的 IPC 通道: ${String(channel)}`));
    }
    return ipcRenderer.invoke(channel, ...args) as Promise<T>;
}

const desktop = {
    /** 渲染层用它区分「跑在桌面壳里」和「浏览器里跑 bun run dev」 */
    isDesktop: true,
    // 注意：sandbox: true 的 preload 里 `require('node:process')` 会报 module not found，
    // 只能用 electron 注入的那个 process 子集（platform/arch/versions…）
    platform: process.platform,
    invoke,
    ping: () => invoke<string>("app:ping"),
    appInfo: () => invoke<AppInfo>("app:info"),
    openExternal: (url: string) => invoke<boolean>("shell:open-external", url),
};

export type DesktopBridge = typeof desktop;

contextBridge.exposeInMainWorld("desktop", desktop);
