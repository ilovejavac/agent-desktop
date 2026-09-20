/// <reference types="vite/client" />
/// <reference types="vite-plugin-pages/client-react" />

interface ImportMetaEnv {
  /** 后台接口地址，由 .env.development / .env.production 提供，读取入口见 @/lib/env */
  readonly VITE_API_BASE_URL?: string;
}
