import { contextBridge, ipcRenderer, webUtils } from 'electron';

import { EVENT_CHANNEL_PATTERN, IPC_CHANNEL_PATTERN } from './ipc/channel.ts';

/**
 * Preload：把**一个通用 invoke + 一个通用 on** 暴露给渲染进程。
 *
 * 这里刻意没有通道清单 —— 通道的唯一真相是 service/ 下的文件
 * （main 命令由 electron/ipc/register.ts 注册；main 事件和 worker 事件分别使用各自的传输）。
 * 所以**新增 IPC 时这个文件永远不用改**。
 *
 * 两个通道名都带方向后缀（`:ipc` / `:events`），所以这里能按方向校验：
 * invoke 只接受命令通道，on 只接受事件通道。这样同名的方法和事件不会混。
 *
 * 白名单在这里是多余的：合法通道集合 == 已注册的 handler / 已声明的事件集合，
 * 而主进程本来就会拒绝未注册的通道（`No handler registered for 'xxx'`）。
 * 白名单曾拦不住的（已注册通道）它照样拦不住，能拦的只有拼错的名字 ——
 * 那件事交给类型系统（src/shared/lib/ipc.ts）。
 *
 * 渲染层不直接用这个对象，而是用 `desktop`（命令）和 `events`（事件）。
 *
 * 约束：sandbox: true，所以只能用 electron 模块，不能 require node:fs 等。
 */

// Port delivery uses transfer, not contextBridge serialization. The renderer installs
// its message listener before requesting a port; nonce rejects stale-document handoffs.
ipcRenderer.on('wali:thread-port', (event, connection: { group: string; nonce: string }) => {
    window.postMessage({ type: 'wali:thread-port', ...connection }, '*', event.ports);
});
ipcRenderer.on('wali:thread-disconnected', (_event, connection: { group: string; nonce: string }) => {
    window.postMessage({ type: 'wali:thread-disconnected', ...connection }, '*');
});

const bridge = {
    platform: process.platform,
    /**
     * 取原生文件在磁盘上的绝对路径。拖放、文件选择与从 Finder 复制粘贴得到的 `File`
     * 都带有真实路径；剪贴板截图等没有磁盘来源的 `File` 返回空字符串。
     */
    getPathForFile: (file: File): string => webUtils.getPathForFile(file),
    requestThreadPort: (group: string, nonce: string): void => {
        ipcRenderer.send('wali:thread-connect', group, nonce);
    },

    invoke: (channel: string, ...args: unknown[]): Promise<unknown> => {
        if (typeof channel !== 'string' || !IPC_CHANNEL_PATTERN.test(channel)) {
            return Promise.reject(new Error(`[preload] 不是合法的命令通道名: ${String(channel)}（期望 <分组>:<方法>:ipc）`));
        }
        return ipcRenderer.invoke(channel, ...args);
    },

    /** 主进程 → 渲染层的事件；返回取消订阅函数 */
    on: (event: string, listener: (payload: unknown) => void): (() => void) => {
        if (typeof event !== 'string' || !EVENT_CHANNEL_PATTERN.test(event)) {
            // 只可能由代码 bug 触发（名字是渲染层客户端按类型拼的），
            // 但订阅失败不该把应用带崩，所以记一条错并返回空的取消函数
            console.error(`[preload] 不是合法的事件通道名: ${String(event)}（期望 <分组>:<事件>:events）`);
            return () => {};
        }
        // 只把 payload 交给渲染层：IpcRendererEvent 不可结构化克隆，
        // 而且它带着 sender，传过去等于把 ipcRenderer 漏给页面
        const handler = (_event: Electron.IpcRendererEvent, payload: unknown) => listener(payload);
        ipcRenderer.on(event, handler);
        return () => ipcRenderer.off(event, handler);
    },
};

/** 给渲染层用的类型（src/vite-env.d.ts 里的 Window.waliIpc） */
export type WaliIpcBridge = typeof bridge;

contextBridge.exposeInMainWorld('waliIpc', bridge);
