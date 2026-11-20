import path from 'node:path';
import { app, BrowserWindow, Menu, nativeImage, Tray } from 'electron';
import { closeAction } from './window-lifecycle.ts';
import { isReloadNavigation, isReloadShortcut } from './reload-policy.ts';

import { closeDatabase } from './database-client.ts';
import { configureJsonStorePath } from './json-store-runtime.ts';
import { ThreadHost } from './thread/host.ts';
import { registerIpcModules } from './ipc/register.ts';
import { devServerUrl, isDev, openExternal } from './runtime.ts';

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
    app.setPath('userData', path.join(app.getPath('appData'), 'wali-client-dev'));
}

/** 打包后 dist/ 与 dist-electron/ 都在应用根目录（asar 内），dev 下就是项目根目录 */
const appRoot = app.getAppPath();
const preloadEntry = path.join(appRoot, 'dist-electron/preload.cjs');
const rendererEntry = path.join(appRoot, 'dist/index.html');

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
const threadHost = new ThreadHost(path.join(appRoot, 'dist-electron'), app.isPackaged ? path.join(process.resourcesPath, 'thread-runtime') : undefined);
let exiting = false;
let drained = false;

/** dev 下的 vite dev server、以及本地的 file:// 属于「应用内部」，其余都当外链处理 */
function isInternalUrl(rawUrl: string): boolean {
    try {
        if (new URL(rawUrl).protocol === 'file:') return true;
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
        title: 'wali-client',
        titleBarStyle: 'hidden',
        ...(process.platform !== 'darwin'
            ? {
                  titleBarOverlay: { color: '#fafbfb', symbolColor: '#4b4b4b', height: 32 },
              }
            : {}),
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
    window.webContents.on('before-input-event', (event, input) => {
        if (isReloadShortcut(input)) event.preventDefault();
    });

    window.once('ready-to-show', () => {
        if (!exiting) window.show();
    });
    window.on('close', (event) => {
        if (closeAction(process.platform, exiting) === 'hide') {
            event.preventDefault();
            window.hide();
        }
    });

    // 渲染层里的 <a target="_blank"> / window.open 一律转给系统浏览器，不在应用内开新窗口
    window.webContents.setWindowOpenHandler(({ url }) => {
        void openExternal(url);
        return { action: 'deny' };
    });

    // Block reloads of the current document, not navigation to another internal URL.
    window.webContents.on('will-frame-navigate', (event) => {
        if (event.isMainFrame && isReloadNavigation(event.url, window.webContents.getURL())) event.preventDefault();
    });
    window.webContents.on('will-navigate', (event, url) => {
        if (isInternalUrl(url)) {
            if (isReloadNavigation(url, window.webContents.getURL())) event.preventDefault();
            return;
        }
        event.preventDefault();
        void openExternal(url);
    });

    // 生产环境禁止 window.opener 之类的默认行为之外的额外能力，保持默认 webPreferences 即可

    if (isDev) void window.loadURL(devServerUrl);
    else void window.loadFile(rendererEntry);

    window.on('closed', () => {
        if (mainWindow === window) mainWindow = null;
    });
}

function showWindow(): void {
    if (!mainWindow || mainWindow.isDestroyed()) createWindow();
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.show();
    mainWindow?.focus();
}
function createTray(): void {
    const iconPath = app.isPackaged ? path.join(process.resourcesPath, 'tray.png') : path.join(appRoot, 'electron/resources/icon.png');
    const icon = nativeImage.createFromPath(iconPath).resize({ width: 20, height: 20 });
    tray = new Tray(icon);
    tray.setToolTip('wali-client');
    tray.setContextMenu(
        Menu.buildFromTemplate([
            { label: '打开主窗口', click: showWindow },
            { label: '退出', click: () => app.quit() },
        ]),
    );
    tray.on('double-click', showWindow);
}

// 单实例：第二次启动时把已有窗口拉到前台，而不是再开一个进程
const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        showWindow();
    });

    void app.whenReady().then(() => {
        // Never expose Electron's default Reload/Force Reload menu roles. Keep Cmd+Q.
        Menu.setApplicationMenu(
            process.platform === 'darwin'
                ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
                : null,
        );
        // main service 与 utility/worker 必须解析到同一个数据库文件。
        process.env.WALI_DATABASE_PATH = path.join(app.getPath('userData'), 'wali.sqlite3');
        // JSON store 与 SQLite 分开存，避免简单数据也进关系表。
        configureJsonStorePath();
        registerIpcModules();
        createWindow();
        createTray();
        // Fork all independent modules without waiting for any ready before showing the renderer.
        threadHost.start();

        app.on('activate', () => {
            // macOS: 点 Dock 图标时如果没有窗口就重建
            if (!exiting) showWindow();
        });
    });

    app.on('before-quit', (event) => {
        if (drained) return;
        event.preventDefault();
        if (exiting) return;
        exiting = true;
        void threadHost.shutdown().finally(() => {
            try {
                closeDatabase();
            } finally {
                drained = true;
                app.quit();
            }
        });
    });
    app.on('window-all-closed', () => {
        if (process.platform === 'linux') app.quit();
    });
    process.once('SIGTERM', () => app.quit());
    process.once('SIGINT', () => app.quit());
}
