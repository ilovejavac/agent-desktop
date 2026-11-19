/// <reference types="vite/client" />
/// <reference types="vite-plugin-pages/client-react" />

import type { WaliIpcBridge } from '~/electron/preload.ts';

// 有 import 之后本文件就是模块了，全局声明必须放进 declare global
declare global {
    interface ImportMetaEnv {
        /** 后台接口地址，由 .env.development / .env.production 提供，读取入口见 @/lib/env */
        readonly VITE_API_BASE_URL?: string;
    }

    interface Window {
        /** 由 electron/preload.ts 注入；浏览器里（bun run dev）是 undefined */
        readonly waliIpc?: WaliIpcBridge;
    }
}
