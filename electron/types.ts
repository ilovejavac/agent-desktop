/**
 * 主进程 ↔ 渲染进程共享的类型（只放类型，编译后被完全擦除）。
 */

/** `app:info` 通道的返回结构，同时约束 electron/main.ts 与 electron/preload.ts */
export interface AppInfo {
    name: string;
    version: string;
    platform: string;
    electron: string;
    chrome: string;
    node: string;
    dev: boolean;
}
