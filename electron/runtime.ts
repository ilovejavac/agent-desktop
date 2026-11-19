import process from 'node:process';
import { shell } from 'electron';

/**
 * 主进程运行时里到处都要用的东西。
 *
 * 单独放一个文件是为了**避免循环 import**：service/*.main.ts 需要 isDev / openExternal，
 * 而它们是由 electron/ipc/register.ts 加载的、register.ts 又被 electron/main.ts 加载 ——
 * 如果这些东西留在 main.ts 里，就会绕回 main.ts 形成环。
 */

/** dev（`bun run dev:electron`）由 scripts/electron/dev.ts 注入；打包后为空 */
export const devServerUrl = process.env.VITE_DEV_SERVER_URL ?? '';

export const isDev = devServerUrl.length > 0;

/** 只有这些协议允许交给系统浏览器，其它一律拒绝（防止 file:// / custom scheme 被外链利用） */
const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export async function openExternal(rawUrl: string): Promise<boolean> {
    let url: URL;
    try {
        url = new URL(rawUrl);
    } catch {
        return false;
    }
    if (!EXTERNAL_PROTOCOLS.has(url.protocol)) return false;

    await shell.openExternal(url.toString());
    return true;
}
