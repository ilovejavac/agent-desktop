import path from "node:path";
import { BrowserWindow, app } from "electron";

import { monitorMainThread } from "./diagnostics.ts";
import { ThreadHost } from './thread/host.ts';
import { registerIpcModules } from "./ipc/register.ts";
import { devServerUrl, isDev, openExternal } from "./runtime.ts";

/**
 * Electron 主进程。
 *
 * 两种运行形态：
 *   - dev（`bun run dev:electron`）：`VITE_DEV_SERVER_URL` 由 scripts/electron/dev.ts 注入，
 *     窗口加载 vite dev server，改渲染层代码走 HMR，改本文件/preload 由 dev 脚本重启 electron。
 *   - 打包后：`VITE_DEV_SERVER_URL` 为空，窗口加载 `dist/index.html`。
 *
 * 产物由 scripts/electron/{dev,package}.ts 用 esbuild 打成 CJS（dist-electron/main.cjs）——
 * 因为 package.json 是 `"type": "module"`，所以这里写 ESM 源码、输出 .cjs。
 */

// dev 与打包后的应用分开存 storage / 单实例锁目录：
// 否则「先开着开发窗口、再开打包版本」时后启动的那个会直接退出（SingletonLock 冲突），
// 而且渲染层 localStorage 里的调试配置（如 apiBaseUrl 覆盖）会互相污染。
if (isDev) {
    app.setPath("userData", path.join(app.getPath("appData"), "wali-client-dev"));
}

// 主进程是单 JS 线程：任何同步工作（node:sqlite 查询、*Sync 文件操作、大 JSON.parse）
// 都会把窗口事件、菜单、以及所有 IPC（含推给渲染层的事件流）一起停住。
// 这里把"卡了多久"变成日志 —— 比用户报"有点卡"有用得多。
monitorMainThread();

/** 打包后 dist/ 与 dist-electron/ 都在应用根目录（asar 内），dev 下就是项目根目录 */
const appRoot = app.getAppPath();
const preloadEntry = path.join(appRoot, "dist-electron/preload.cjs");
const rendererEntry = path.join(appRoot, "dist/index.html");

let mainWindow: BrowserWindow | null = null;
const threadHost = new ThreadHost(path.join(appRoot, 'dist-electron'));
let exiting = false;
let drained = false;

/** dev 下的 vite dev server、以及本地的 file:// 属于「应用内部」，其余都当外链处理 */
function isInternalUrl(rawUrl: string): boolean {
    try {
        if (new URL(rawUrl).protocol === "file:") return true;
    } catch {
        return false;
    }
    return isDev && rawUrl.startsWith(devServerUrl);
}

function createWindow(): void {
    const window = new BrowserWindow({
        width: 1280,
        height: 832,
        minWidth: 880,
        minHeight: 600,
        title: "wali-client",
        // 与 AppLayout 外层的 bg-gray-100 一致，避免启动瞬间闪白/闪黑
        backgroundColor: "#f3f4f6",
        show: false,
        webPreferences: {
            preload: preloadEntry,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });

    mainWindow = window;
    threadHost.attach(window.webContents);

    window.once("ready-to-show", () => window.show());

    // 渲染层里的 <a target="_blank"> / window.open 一律转给系统浏览器，不在应用内开新窗口
    window.webContents.setWindowOpenHandler(({ url }) => {
        void openExternal(url);
        return { action: "deny" };
    });

    // 拦截应用窗口自身被导航到外部地址（例如误写成 location.href 的外链）
    window.webContents.on("will-navigate", (event, url) => {
        if (isInternalUrl(url)) return;
        event.preventDefault();
        void openExternal(url);
    });

    // 生产环境禁止 window.opener 之类的默认行为之外的额外能力，保持默认 webPreferences 即可

    if (isDev) void window.loadURL(devServerUrl);
    else void window.loadFile(rendererEntry);

    window.on("closed", () => {
        if (mainWindow === window) mainWindow = null;
    });
}

// 单实例：第二次启动时把已有窗口拉到前台，而不是再开一个进程
const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
    app.quit();
} else {
    app.on("second-instance", () => {
        if (!mainWindow) return;
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
    });

    void app.whenReady().then(() => {
        threadHost.start();
        registerIpcModules();
        createWindow();

        app.on("activate", () => {
            // macOS: 点 Dock 图标时如果没有窗口就重建
            if (!exiting && BrowserWindow.getAllWindows().length === 0) createWindow();
        });
    });

    app.on('before-quit', event => {
        if (drained) return;
        event.preventDefault();
        if (exiting) return;
        exiting = true;
        void threadHost.shutdown().finally(() => { drained = true; app.quit(); });
    });
    app.on("window-all-closed", () => app.quit());
}
