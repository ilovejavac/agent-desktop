import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';
import react from '@vitejs/plugin-react';
import UnoCSS from 'unocss/vite';
import AutoImport from 'unplugin-auto-import/vite';
import Pages from 'vite-plugin-pages';
import { defineConfig } from 'vite';

/**
 * 渲染层（纯 web）的构建/开发配置。
 *
 * 桌面壳（electron/）不在这里打包 —— 它由 scripts/electron/*.ts 用 esbuild 单独产出到 dist-electron/，
 * 所以 `bun run dev` 只起一个 web dev server，可以纯粹当浏览器前端预览用。
 *
 * ⚠️ 端口改动要同步 scripts/electron/shared.ts 里的 DEV_SERVER_PORT（那个文件也读同一个环境变量）。
 */
const DEV_SERVER_PORT = Number(process.env.DEV_SERVER_PORT ?? 1520);

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
    // 打包后用相对路径：electron 从 file://.../app.asar/dist/index.html 加载，
    // 默认的绝对路径 "/assets/..." 会指向 file:///assets/... 直接白屏。
    // dev server 保持绝对路径：相对路径在深层路由刷新时会把 ./src/main.tsx
    // 解析成 /extension/src/main.tsx 而 404。
    // （真要单独部署到 web 子路径，用 `vite build --base=/xxx/` 覆盖即可。）
    base: command === 'build' ? './' : '/',
    plugins: [
        react({ compiler: true }),
        // UnoCSS: config lives in `uno.config.ts`
        UnoCSS(),
        // Auto import: no need to write imports for react / react-router-dom / useHotkeys
        AutoImport({
            imports: [
                'react',
                'react-router-dom',
                'react-dom',
                {
                    'react-hotkeys-hook': ['useHotkeys', 'useHotkeysContext', 'useRecordHotkeys', 'isHotkeyPressed'],
                },
                {
                    // Motion（原 framer-motion）：motion.div / <AnimatePresence> / <MotionConfig>
                    'motion/react': ['motion', 'AnimatePresence', 'MotionConfig'],
                },
                {
                    // dayjs 是默认导出，绑定成全局 `dayjs`（需要 datejs 插件时自行 extend）
                    dayjs: [['default', 'dayjs']],
                },
            ],
            dts: 'src/auto-imports.d.ts',
            viteOptimizeDeps: true,
        }),
        // File based routing: every file in `src/pages` becomes a route
        Pages({
            dirs: 'src/pages',
            resolver: 'react',
        }),
    ],

    resolve: {
        alias: {
            // `@/xxx` -> `src/xxx`
            '@': fileURLToPath(new URL('./src', import.meta.url)),
            // `~/xxx` -> 项目根目录的 xxx（service/、electron/、生成的 service.generated.ts）
            // 与 tsconfig.json 的 paths 和 scripts/electron/shared.ts 的 esbuild alias 保持一致
            '~': fileURLToPath(new URL('.', import.meta.url)),
        },
    },

    server: {
        port: DEV_SERVER_PORT,
        // 桌面壳按固定地址加载页面，端口被占用时要直接失败而不是悄悄换一个
        strictPort: true,
        watch: {
            // 实现与桌面产物不触发前端 HMR；service.generated.ts 含前端路由，必须继续监听。
            ignored: ['**/dist-electron/**', '**/release/**', '**/service/**'],
        },
    },
}));
