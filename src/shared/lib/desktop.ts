/**
 * 桌面壳（electron）能力的唯一访问入口 —— 替代原来 Tauri 的全局 `invoke` 自动导入。
 *
 * 纯 web 预览（`bun run dev`）下没有 `window.desktop`，需要桌面能力的地方先用 `isDesktop` 判断，
 * 别让浏览器里的开发流程因为缺壳而炸掉。
 */

/**
 * `app:info` 的返回结构。
 *
 * 这里故意再声明一份、不从 electron/types.ts 引：electron 属于另一个 tsconfig 工程
 * （tsconfig.node.json 是 composite 引用），跨工程 import 会要求先构建出 .d.ts。
 * 改通道返回时两边（electron/types.ts 与这里）一起改。
 */
interface DesktopAppInfo {
    name: string;
    version: string;
    platform: string;
    electron: string;
    chrome: string;
    node: string;
    dev: boolean;
}

/** 只允许这三种协议交给外部打开，其它（file: / javascript: / 自定义 scheme）一律拒绝 */
const EXTERNAL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/** 与 electron/preload.ts 的 CHANNELS 一一对应；新增通道两边一起加 */
interface DesktopBridge {
    readonly isDesktop: true;
    readonly platform: string;
    invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T>;
    ping(): Promise<string>;
    appInfo(): Promise<DesktopAppInfo>;
    openExternal(url: string): Promise<boolean>;
}

declare global {
    interface Window {
        /** 由 electron/preload.ts 注入；浏览器里是 undefined */
        readonly desktop?: DesktopBridge;
    }
}

/** 当前是否跑在 electron 壳里（而不是浏览器里跑 vite） */
export const isDesktop = window.desktop?.isDesktop === true;

/** 把用户/内容里来的地址收敛成「要么是允许的外部链接，要么什么都不做」 */
function toExternalUrl(rawUrl: string): string | null {
    try {
        const url = new URL(rawUrl);
        return EXTERNAL_PROTOCOLS.has(url.protocol) ? url.toString() : null;
    } catch {
        return null;
    }
}

/**
 * 用系统浏览器打开链接。
 *
 * 桌面壳里交给主进程（走 `shell:open-external`，主进程会再校验一次协议）；
 * 浏览器里退化成「造一个 <a target="_blank"> 并点击」——
 * 不用 window.open：带 noopener 的 window.open 按规范返回 null，拿不到「成功 / 被拦」的信号。
 */
export async function openExternal(rawUrl: string): Promise<boolean> {
    const url = toExternalUrl(rawUrl);
    if (!url) return false;

    if (window.desktop) return window.desktop.openExternal(url);

    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.click();
    return true;
}

/** 应用版本等信息；浏览器里返回 null */
export async function getAppInfo(): Promise<DesktopAppInfo | null> {
    return window.desktop ? window.desktop.appInfo() : null;
}
