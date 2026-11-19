/**
 * 后台地址的唯一读取入口。
 *
 * 优先级：
 *   1. 运行时覆盖（localStorage）—— 已打包的桌面端要临时指向测试服时，不用重新打包
 *   2. 构建时注入的 VITE_API_BASE_URL
 *      - .env.development  → bun run dev / bun run dev:electron
 *      - .env.production   → bun run build / bun run build:electron
 */
const STORAGE_KEY = 'wali.apiBaseUrl';

export const DEFAULT_API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim() ?? '';

export function getApiBaseUrl(): string {
    try {
        return localStorage.getItem(STORAGE_KEY)?.trim() || DEFAULT_API_BASE_URL;
    } catch {
        // 少数 webview / 隐私模式下 localStorage 可能不可用，退回构建时配置
        return DEFAULT_API_BASE_URL;
    }
}

/** 传 undefined / null / "" 表示清除覆盖，回到构建时配置 */
export function setApiBaseUrl(url?: string | null): void {
    try {
        const next = url?.trim();
        if (next) localStorage.setItem(STORAGE_KEY, next.replace(/\/+$/, ''));
        else localStorage.removeItem(STORAGE_KEY);
    } catch {
        // ignore
    }
}

if (import.meta.env.DEV && !DEFAULT_API_BASE_URL) {
    // 配置缺失时所有请求都会指向相对路径并失败，dev 下直接抛错，让 Vite 的错误遮罩暴露问题
    throw new Error('[env] 缺少 VITE_API_BASE_URL，请检查 .env.development / .env.production');
}

if (import.meta.env.DEV) {
    // 调试便利：devtools console 里直接 apiBaseUrl.set("http://10.0.0.5:8080") 切换后台
    Object.assign(window, { apiBaseUrl: { get: getApiBaseUrl, set: setApiBaseUrl } });
}
