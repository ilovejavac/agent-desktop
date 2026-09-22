# wali-client

wali 客户端：`src/` 是纯 web 的 Vite + React 渲染层，外面套一层 Electron 桌面壳
（原来是 Tauri / Rust，已替换 —— `src-tauri/` 已删除）。

## 目录

| 路径 | 说明 |
| --- | --- |
| `src/` | 渲染层源码。不依赖任何桌面 API，浏览器里能完整跑 |
| `electron/` | Electron 主进程 / preload（TS 源码） |
| `scripts/electron/` | dev 编排与出包脚本 |
| `electron/resources/` | 应用图标，也是 electron-builder 的 `buildResources` |
| `dist/` | `vite build` 的渲染层产物 |
| `dist-electron/` | esbuild 打出的 `main.cjs` / `preload.cjs` |
| `release/` | electron-builder 的安装包输出 |

## 命令

| 命令 | 作用 |
| --- | --- |
| `bun run dev` | **只起 web dev server**（http://localhost:1520），前端开发/预览用这个，不开窗口 |
| `bun run dev:electron` | 打 main/preload + 起 dev server + 开 Electron 窗口（改渲染层走 HMR，改 `electron/` 自动重启窗口） |
| `bun run build` | `tsc` + `vite build`，只产出 `dist/` |
| `bun run build:electron` | 渲染层构建 + 主进程打包 + electron-builder 出安装包（`-- --dir` 只出解包目录，快很多） |
| `bun run preview` | 预览 `dist/` 的静态产物 |
| `bun run api:gen` | 由 OpenAPI spec 生成接口代码（见 `orval.config.ts`） |

默认 dev 端口是 1520；本机已被别的进程占住时（vite 是 `strictPort`，不会自己换端口）：

```bash
DEV_SERVER_PORT=1600 bun run dev            # 纯 web 预览换端口
DEV_SERVER_PORT=1600 bun run dev:electron   # 桌面壳跟着一起换
```

## 桌面壳怎么和渲染层对接

- 主进程只通过 `electron/preload.ts` 暴露的 `window.desktop` 给渲染层能力，通道是白名单（见 `CHANNELS`）。
- 渲染层统一从 `@/shared/lib/desktop` 取（`isDesktop` / `openExternal` / `getAppInfo`），
  不要在业务代码里直接摸 `window.desktop`。
- 加一个 IPC：`electron/main.ts` 的 `registerIpcHandlers` 加 handler → `electron/preload.ts` 的
  `CHANNELS` 加通道名 → `src/shared/lib/desktop.ts` 加方法。
- `electron/` 里的源码用 ESM 写，esbuild 打成 CJS（`package.json` 是 `"type": "module"`，
  所以产物扩展名必须是 `.cjs`，`main` 字段也指向它）。

## 环境变量

`VITE_API_BASE_URL` 按 `.env.development` / `.env.production` 注入，读取入口是 `src/shared/lib/env.ts`
（支持运行时用 localStorage 覆盖，已打包的桌面端可以不改包直接指到测试服）。

dev 下 electron 用单独的用户数据目录（`wali-client-dev`，见 `electron/main.ts` 的 `app.setPath`），
所以开发窗口和打包后的应用可以同时开着，localStorage 里的调试配置也互不干扰。

## 打包时的几个坑（都已处理，别改回去）

- **`base` 必须是相对路径**：electron 从 `file://.../app.asar/dist/index.html` 加载页面，
  `base: "/"` 会让资源指向 `file:///assets/...` 直接白屏。`vite.config.ts` 只在 build 时用 `"./"`
  （dev server 保持 `"/"`，否则深层路由刷新会把 `./src/main.tsx` 解析到 `/extension/src/main.tsx`）。
- **`file://` 下用 hash 路由**：asar 里的文件路径既匹配不到 `"/"`，`pushState` 出来的
  `file:///login` 重新加载又是 ERR_FILE_NOT_FOUND。见 `src/app/routes.ts`。
- **asar 里不能有 node_modules**：主进程与渲染层都已 bundle，`scripts/electron/package.ts` 里必须保留
  `!**/node_modules/**/*`，否则 react/shiki 这些会被多塞 100MB+。
- macOS 本地出包不会签名（`skipped macOS application code signing`），自己用没问题；
  要分发得配 Developer ID 证书 + notarize。

## IDE

VS Code / WebStorm 直接打开本目录即可；Rust / Tauri 相关插件可以卸掉了。
