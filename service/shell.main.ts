import { openExternal } from '~/electron/runtime.ts';

/**
 * 用系统浏览器打开链接。
 *
 * 渲染层：`desktop.shell.openExternal(url)` → 通道 shell:openExternal
 * 协议白名单在 electron/runtime.ts 里（http / https / mailto），主进程会再校验一次。
 *
 * 删掉这个文件就等于关掉渲染层这个能力（主进程的窗口外链拦截不收影响，
 * 那条路径在 electron/main.ts 里直接用 runtime.ts 的 openExternal）。
 */
export default {
    openExternal: (url: string): Promise<boolean> => openExternal(url),
};
