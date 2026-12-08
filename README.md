# wali-client

wali 客户端：`src/` 是纯 web 的 Vite + React 渲染层，外面套一层 Electron 桌面壳
（原来是 Tauri / Rust，已替换 —— `src-tauri/` 已删除）。

## 目录

| 路径                          | 说明                                                |
|-------------------------------|-----------------------------------------------------|
| `src/`                        | 渲染层源码。不依赖任何桌面 API，浏览器里能完整跑    |
| `electron/`                   | Electron 主进程 / preload（TS 源码）                |
| `electron/database.ts`        | SQLite 连接、通用查询和按 service 迁移              |
| `electron/database-client.ts` | 默认 7、最大 10 的静态连接池与数据库入口            |
| `electron/json-store.ts`      | LowDB 单文件 JSON 存储                              |
| `electron/storage.ts`         | 链式文件存储入口                                    |
| `scripts/electron/`           | dev 编排与出包脚本                                  |
| `electron/resources/`         | 应用图标，也是 electron-builder 的 `buildResources` |
| `dist/`                       | `vite build` 的渲染层产物                           |
| `dist-electron/`              | esbuild 打出的 `main.cjs` / `preload.cjs`           |
| `release/`                    | electron-builder 的安装包输出                       |

## 命令

| 命令                     | 作用                                                                                              |
|--------------------------|---------------------------------------------------------------------------------------------------|
| `bun run dev`            | **只起 web dev server**（http://localhost:1520），前端开发/预览用这个，不开窗口                   |
| `bun run dev:electron`   | 打 main/preload + 起 dev server + 开 Electron 窗口（改渲染层走 HMR，改 `electron/` 自动重启窗口） |
| `bun run build`          | `tsc` + `vite build`，只产出 `dist/`                                                              |
| `bun run build:electron` | 渲染层构建 + 主进程打包 + electron-builder 出安装包（`-- --dir` 只出解包目录，快很多）            |
| `bun run preview`        | 预览 `dist/` 的静态产物                                                                           |
| `bun run api:gen`        | 由 OpenAPI spec 生成接口代码（见 `orval.config.ts`）                                              |
| `bun run test:db`        | 验证 SQLite 迁移与持久化（Node 22+）                                                              |
| `bun run test:json`      | 验证 LowDB JSON 文件读写                                                                          |

默认 dev 端口是 1520；本机已被别的进程占住时（vite 是 `strictPort`，不会自己换端口）：

```bash
DEV_SERVER_PORT=1600 bun run dev            # 纯 web 预览换端口
DEV_SERVER_PORT=1600 bun run dev:electron   # 桌面壳跟着一起换
```

## 桌面壳怎么和渲染层对接

- 主进程只通过 `electron/preload.ts` 暴露通用 `window.waliIpc` 桥；渲染层统一从
  `@/shared/lib/ipc.ts` 取 `desktop.*` / `events.*`，不要直接摸 `window.waliIpc`。
- 加一个 IPC：在 `service/` 下新增 `<name>.main.ts`（主进程短操作）或 `<name>.worker.ts`
  （worker 长操作），`scripts/electron/ipc-scan.ts` 会自动生成通道和渲染层类型。
  preload 不需要改。
- `electron/` 里的源码用 ESM 写，esbuild 打成 CJS（`package.json` 是 `"type": "module"`，
  所以产物扩展名必须是 `.cjs`，`main` 字段也指向它）。

## 环境变量

`VITE_API_BASE_URL` 按 `.env.development` / `.env.production` 注入，读取入口是 `src/shared/lib/env.ts`
（支持运行时用 localStorage 覆盖，已打包的桌面端可以不改包直接指到测试服）。

dev 下 electron 用单独的用户数据目录（`wali-client-dev`，见 `electron/main.ts` 的 `app.setPath`），
所以开发窗口和打包后的应用可以同时开着，localStorage 里的调试配置也互不干扰。

## AI 模型配置

设置页的「AI 模型」管理多个模型配置和默认项。配置保存在 `app.getPath("userData")/wali.sqlite3`，
首次启动时以 `service/chat/chat-options.ts` 作为默认值；聊天输入区只提交模型 ID 和思考强度，worker
再从本机数据库读取协议、API 地址、Key、工作目录和 token 参数。API Key 不会通过模型选择接口返回，编辑时留空会保留已存 Key。
配置修改在当前回复结束后的下一次提交生效。

## SQLite

主进程使用 Electron 内置的 `node:sqlite`，Bun worker 使用 `bun:sqlite`。
两者共享同一个数据库文件，不需要第三方原生模块或 `electron-rebuild`。

- 数据库文件：`app.getPath("userData")/wali.sqlite3`；dev 下是 `wali-client-dev` 目录。
- 连接、通用查询和迁移机制在 `electron/database.ts`；静态 `db` 连接池在
  `electron/database-client.ts`，默认 7 条、最多 10 条。
- 主进程 service 通过 `electron/database-client.ts` 的静态 `db` 取连接池。

业务对象和业务 SQL 应该留在自己的 service 里。例如：

```ts
// service/project.main.ts
import { db } from "~/electron/database-client.ts";

export interface Project {
    id: string;
    name: string;
    updatedAt: number;
}

const PROJECT_MIGRATIONS = [
    `CREATE TABLE IF NOT EXISTS project_items (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        updated_at INTEGER NOT NULL
    ) STRICT;`,
];

let migrated = false;
function database() {
    if (!migrated) {
        db.migrate("project", PROJECT_MIGRATIONS);
        migrated = true;
    }
    return db;
}

export default {
    list: (): Project[] =>
        database().all<{ id: string; name: string; updated_at: number }>(
            "SELECT id, name, updated_at FROM project_items ORDER BY updated_at DESC",
        ).map((row) => ({ id: row.id, name: row.name, updatedAt: row.updated_at })),

    rename: (id: string, name: string): void =>
        db.transaction((connection) => {
            connection.run("UPDATE project_items SET name = ? WHERE id = ?", name, id);
        }),
};
```

- 当前扫描器识别的是 `.main.ts` / `.worker.ts`，没有 `project.service.ts`：短操作写
  `service/project.main.ts`，耗时读写写 `service/project.worker.ts`。
- `.main.ts` 适合短小的同步读写；耗时查询/计算放 `.worker.ts`。Bun worker 通过
  `WALI_DATABASE_PATH` 打开自己的连接，不跨线程传连接对象。
- 迁移按 service 命名空间记录在 `__wali_migrations`；多个 main/worker 连接同时启动也不会重复建表。
- 事务必须使用 `db.transaction((connection) => ...)` 里的 `connection`；不要在回调里
  再调用 `db.run`，否则会借到另一条连接。
- 不向渲染层暴露任意 SQL。重查询建议放到 utility/worker 进程，避免阻塞主进程事件循环。

`desktop.session` 提供 `create({ id, title })`、`list()` 和 `delete(id)`。
`id` 由调用方提供且不可重复，可使用小写字母、数字、连字符和下划线，长度为 1–128 个字符。Agent Core 使用同一个文件 store，按会话 ID 读写 `sessions/rollout-<会话ID>.jsonl`。`storage` 记录文件路径。删除记录会保留文件。

## LowDB

简单配置、少量 UI 状态、缓存索引这类“整份读、改一小块、整份写回”的数据用 LowDB，
不要为了一个字段建 SQLite 表。统一通过链式 `storage.file(...)` 使用。

```ts
// service/project.main.ts
import { storage } from "~/electron/storage.ts";

interface ProjectCache {
    // 示例业务字段：最近打开的项目 id 和最后打开的项目 id，按实际业务替换
    recentIds: string[];
    lastOpened: string | null;
}

// 文件不存在时使用这份完整初始数据；已有文件不会被字段级合并
const store = storage.file("project.json").defaults<ProjectCache>({
    recentIds: [],
    lastOpened: null,
});

export default {
    recent: async (): Promise<string[]> => (await store.read()).recentIds,

    touch: (id: string): Promise<ProjectCache> =>
        store.update((data) => {
            data.recentIds = [id, ...data.recentIds.filter((item) => item !== id)].slice(0, 20);
            data.lastOpened = id;
        }),
};
```

- LowDB 方法是异步的；IPC 会正常等待 `Promise`。
- `defaults(...)` 只在文件不存在/为空时作为整份初始数据，不会给已有文件补字段；
  需要补字段时先 `read()`，自己迁移后再 `write()`。
- `storage.file("project.json")` 相对 `userData/json`；同一个绝对路径在同一个进程/worker 内只打开一次。
- 需要同步 LowDB 时用 `storage.file("config.json").defaultsSync(defaults)`，支持
  `data/read/write/update/reload`；它会阻塞当前线程，只适合启动期小配置。
- 临时数据或指定文件直接给绝对路径、`~/...` 或相对 `userData/json` 的路径：

```ts
import { storage } from "~/electron/storage.ts";

await storage.file("~/.wali/session/2026/11/03/run.jsonl").write([
    { role: "user", text: "hello" },
    { role: "assistant", text: "hi" },
]);

const rows = await storage.file("~/.wali/session/2026/11/03/run.jsonl").read();
await storage.file("~/.wali/session/2026/11/03/run.jsonl").append({ role: "user", text: "next" });

const local = storage.file("temp/report.json").defaults({ rows: [] }); // userData/json/temp/report.json
await local.update((data) => data.rows.push({ id: 1 }));
```

- `.jsonl` 的数组写入/追加会变成每行一个 JSON，`.json` 使用格式化 JSON，其它扩展名按文本处理。
- `storage.file(...).defaults(defaults)` 只用于 `.json` 的 LowDB store。
- LowDB 本身只有 `read/write/update` 和 `data/adapter`；数据查询直接使用原生 JS
  `find/filter/map/push/splice`。没有 SQL 查询、索引、事务或多写者并发。
- 路径应由 service 代码决定，不要把渲染层传入的任意路径直接交给它。
- `.defaults()` 的写入通过 LowDB/steno 原子替换文件；普通 `write()` 是直接覆盖。
  LowDB **不是多写者数据库**：同一个文件只让一个进程/线程写。
  需要关系查询、事务、多个 service 同时写，继续用 SQLite。
- `storage.file(...)` 支持 `read/write/append/exists/delete/defaults`，不要再新增 `xxx(path, data)` 形式的一次性 API。

## 打包时的几个坑（都已处理，别改回去）

- **`base` 必须是相对路径**：electron 从 `file://.../app.asar/dist/index.html` 加载页面，
  `base: "/"` 会让资源指向 `file:///assets/...` 直接白屏。`vite.config.ts` 只在 build 时用 `"./"`
  （dev server 保持 `"/"`，否则深层路由刷新会把 `./src/main.tsx` 解析到 `/extension/src/main.tsx`）。
- **`file://` 下用 hash 路由**：asar 里的文件路径既匹配不到 `"/"`，`pushState` 出来的
  `file:///login` 重新加载又是 ERR_FILE_NOT_FOUND。见 `src/app/routes.ts`。
- **asar 里不能有 node_modules**：主进程与渲染层都已 bundle，`scripts/electron/package.ts` 里必须保留
  `!**/node_modules/**/*`，否则 react/shiki 这些会被多塞 100MB+。
- Electron 发行包在目标平台和架构上构建。打包脚本把当前 Bun、池入口、Worker 和 `agent-core` 锁定的生产依赖放到真实的
  `Resources/thread-runtime` 目录，运行时通过 `process.resourcesPath` 定位。开发脚本使用自己的 `process.execPath`。
- macOS 本地出包不会签名（`skipped macOS application code signing`），自己用没问题；
  要分发得配 Developer ID 证书 + notarize。

## IDE

VS Code / WebStorm 直接打开本目录即可；Rust / Tauri 相关插件可以卸掉了。
