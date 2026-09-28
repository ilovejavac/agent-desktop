# 使用教程：新增一个 service 模块

本教程假设你已经装了依赖、能在项目根目录跑 `bun run dev:electron`。
架构原理看 [README.md](./README.md)；逐项验收记录看 [REVIEW.md](../../tests/thread/REVIEW.md) / [VERIFICATION.md](../../tests/thread/VERIFICATION.md)。

---

## 0. 一张图记住谁在哪跑

```
renderer (React)
   │  ① desktop.report.run(...)        ── MessagePort 直连
   │  ② job.events.item(...)           ── 同一条 Port
   ▼
report utilityProcess（进程 A，应用级，所有窗口共享）
   │
   ├─ worker 线程池：1 → 最多 10，队列 50，空闲 60s 回收到 1
   │     └─ service/report.worker.ts 里的函数在这里执行
   │
   └─ reply 事件 → 回到 renderer

renderer
   │  ③ desktop.app.ping()             ── ipcRenderer.invoke
   ▼
Electron main
   └─ service/app.main.ts 里的函数在这里执行
```

| 你要写的文件 | 跑在哪 | 渲染层怎么调 |
|---|---|---|
| `service/报告.worker.ts` | 该模块专属 utilityProcess 的 worker 池 | `desktop.<模块>.<方法>()` → 普通结果；`task(...)` → 任务句柄 |
| `service/报告.main.ts` | Electron main | `desktop.<模块>.<方法>()` |
| `service/报告.events.ts` | 只是类型 | `emit.<模块>.<事件>()` 发、`events.<模块>.<事件>()` 收 |

规则：
- **文件名决定一切**：`report` → 模块名 `report` → `desktop.report.*`。合法模块名是小写字母开头、只含小写字母/数字/连字符。
- **`.main.ts` 和 `.worker.ts` 同名不能共存**；旧的 `.ipc.ts` 会被扫描器直接报错，不会静默忽略。
- `.events.ts` 必须有一个同名的 `.main.ts` 或 `.worker.ts`，否则报 orphan。
- main 里**不能**用 `task(...)`（类型 + 运行时都拦）。main 是单线程，长任务会把界面卡住。

---

## 1. 五分钟：加一个 worker 模块

### 1.1 写实现

```ts
// service/report.worker.ts
import { setTimeout as delay } from 'node:timers/promises';
import { task, emit } from '~/electron/service.ts';

export default {
    // 普通方法：直接返回业务结果，编译期推导，渲染层 await 到它
    async summary(id: string): Promise<{ id: string; lines: number }> {
        await delay(5);
        return { id, lines: 42 };
    },

    // 长任务：第一个参数是框架注入的 AbortSignal，不要自己传
    generate: task(async (_signal: AbortSignal, text: string, count: number): Promise<number> => {
        const total = Math.max(0, Math.floor(count));
        for (let index = 0; index < total; index++) {
            if (index > 0) await delay(30);
            // task 内 emit = 只发给这个任务的 job.events，不是模块广播
            await emit.report.progress({ index, text });
        }
        await emit.report.finished({ total });
        return total; // 返回值就是 job.result 的结果
    }),
};
```

要点：
- 只从 `~/electron/service.ts` 导入 `task` 和 `emit`。**不要**去导 `electron/thread/events.ts` 或 `electron/ipc/events.ts`——那一个是实现细节，被构建器按文件后缀替换成了正确的发送器。
- `await emit` 只表示后台已接收并加入窗口，不表示前端已消费、绘制或持久化。
- **必须 `return` 或 `await` 完整的工作**。不要写 `void (async () => {...})()` 然后立刻返回——框架只把"handler 返回的那个 Promise"当成执行期；游离的 Promise 既不算占用 worker 槽位，也不能被 `abort()` 正确等待。
- `await emit.xxx(...)` 里已经包含取消检查，不用自己再写 `signal.throwIfAborted()`。但同步死循环必须自己检查 signal（`for` 里跑几千万次不会回到事件循环）。
- 业务代码在 worker 线程里，**不要**碰 `document` / `window`；可以用 Node 能力（`node:fs`、`node:sqlite` 等）。

### 1.2 写事件契约

```ts
// service/report.events.ts
export type Events = {
    progress: { index: number; text: string };
    finished: { total: number };
};
```

必须是 `export type Events` / `export interface Events`，或者 `export type { X as Events }`。不需要也不要有运行时标记。

### 1.3 生成契约 + 看类型

```sh
bun scripts/electron/ipc-scan.ts   # 只生成根目录 service.generated.ts
bunx tsc --noEmit -p tsconfig.json
```

生成物是**纯类型 + 路由**，不含任何业务实现。渲染层的类型、运行时路由、main 注册表、worker 加载器都由它推导。

`dev` / `build` 会自动重扫（含新增/删除文件、改文件后缀、改 `.events.ts` 内容），你手写代码时不需要每次都跑；但**编辑器里要提示类型**就得先跑一次。

### 1.4 渲染层调用

```tsx
import { desktop, events, type RemoteJob } from '@/shared/lib/ipc.ts';

// 普通方法：await 到业务数据
const info = await desktop.report.summary('r-1');

// 任务：立即拿到句柄，然后订阅私有事件
const job = await desktop.report.generate('hello', 100);
const off = job.events.progress(p => setItems(prev => [...prev, p]));
job.events.finished(p => setTotal(p.total));

try {
    const total = await job.result;      // 任务真正结束（含清理）才 resolve
} catch (cause) {
    if ((cause as { code?: string }).code === 'ABORT_ERR') { /* 用户取消 */ }
} finally {
    off();
}

await job.abort();   // 只是"受理取消"；要等结束还是 await job.result
```

- `job.events.<事件>(listener)` 返回退订函数。新观察会从零重放运行中窗口；超出窗口需要业务快照。普通后加监听从当前边界接收。已结束任务的流已释放，不保证迟到监听收到首批事件。
- `RemoteJob` 也提供 `id` / `state`（`queued | running | cancelling | succeeded | failed | cancelled`）。
- 只想存"控制句柄"时用 `useRef<RemoteJob | null>(null)`，不要写 `Awaited<ReturnType<typeof desktop.x.y>>`。
- 想收 `.main.ts` 模块的广播事件，用 `events.<模块>.<事件>(listener)`；worker 模块的**普通方法**里的 `emit` 也是这条广播路径。

### 1.5 页面卸载 / 刷新

**切页面、关窗口、刷新都不取消任务**——任务属于应用。页面只要退订：

```tsx
useEffect(() => {
    const d = [job.events.progress(listener), job.events.finished(listener)];
    return () => { for (const off of d) off(); };   // 只退订
}, [job]);
```

刷新后恢复用 `useJob`（框架按 jobId 观察原任务，通过窗口或业务快照重建，不重新提交 task）：

```tsx
import { useJob } from '@/shared/lib/use-job.ts';

sessionStorage.setItem('reportJobId', job.id);          // 持久化由你自己负责
const { job, error } = useJob<typeof desktop.report.generate>(sessionStorage.getItem('reportJobId'));
```

`useJob(job.id)`（带类型的 `JobId`）能推导出结果和事件类型；传普通字符串时必须给显式泛型。卸载后的晚到订阅会抛 `JOB_VIEW_DISPOSED`。

应用级 `automationSession` 持有 A/B 各自的业务数据和 `job.events`，页面用 `useSyncExternalStore` 分别订阅任务状态、条数、64 条数据块。切页继续累计，RAF 暂停时也能读取最新状态。sessionStorage 只保存 jobId；刷新后没有本地业务数据，不能把裸 lastSeq 当作恢复依据。暂时断连保留原 result Promise，后台代次丢失明确报错，由用户手动重新开始。

### 1.6 添加类型化业务快照

```ts
// 每次执行各自拥有 items，不用模块全局单一 active 状态。
run: task.withSnapshot<{ items: string[] }>()(async (signal, snapshot, text: string) => {
    const items: string[] = [];
    snapshot.provide(() => snapshot.capture({ items }));
    items.push(text);
    await emit.report.progress({ index: 0, text });
    signal.throwIfAborted();
    return items.length;
})
```

`capture` 同步固定值和覆盖水位。异步 provider 可以先 capture、再 await、再返回该 capture；不能把较旧业务快照标成读取结束时的新序号。状态修改与对应 emit 应在同一同步步骤里进行。provider 只在该任务的原 Worker 中读取，任务完成后释放，框架不缓存最终业务快照。

```ts
const job = await desktop.report.run('hello');
const offSnapshot = job.snapshots(value => store.replace(value));
const offEvent = job.events.progress(item => store.append(item));
```

先同步注册快照与事件处理器。监听器同步更新业务状态，UI 通知另行按帧合批；抛错不会推进 cursor 或 ACK。检查 `job.connection` / `job.recoveryError`；修复应用逻辑后可 `await job.recover()` 读取业务快照，这不会重跑任务。没有 provider 或没有前端快照处理器会得到明确恢复错误。

---

## 2. 加一个 main 模块（原生能力）

```ts
// service/tray.main.ts
import { tray } from 'electron';

export default {
    isSupported(): boolean { return Boolean(tray); },
};
```

- 直接 `export default { ... }`，**不用** `main({...})` 包装（那个 API 已经删了）。
- 只能用普通方法；写 `task(...)` 会在生成类型的编译阶段报错，运行时注册也会拒绝。
- 这些方法走 `ipcRenderer.invoke` → `ipcMain.handle`，运行在 Electron main 里——所以**只放窗口/托盘/原生对话框/系统集成**这类短操作。真正的业务和耗时段放在 `.worker.ts`。

---

## 3. 事件三种路径，别搞混

| 你在哪 emit | 谁收到 | 渲染层怎么写 |
|---|---|---|
| `.worker.ts` 的 `task` 内 | 只有这个任务 | `job.events.<事件>()` |
| `.worker.ts` 的普通方法内 | 该模块的所有订阅者（跨窗口） | `events.<模块>.<事件>()` |
| `.main.ts` 任意方法内 | 所有窗口 | `events.<模块>.<事件>()` |

- 事件按**完整频道名**分发：`item1` 和 `item2` 互不影响，退订一个不动另一个。
- 但**同名广播不按调用隔离**：同一个模块里两个普通调用都 emit `item1`，订阅者收到的两路会混在一起。需要"这次调用的事件只有这份订阅收得到"就用 `task` + `job.events`。
- worker 里 emit 到别的模块的事件名会当场被拒（`EVENT_WRONG_MODULE`），不会"返回成功但事件静默丢掉"。
- 留存：每个运行中任务最近 64 条；单条完整编码不超过 256 KiB，无额外窗口总字节上限。超限报 `EVENT_TOO_LARGE`，业务应分块。await emit 只等后台接收，不等 UI 消费或落盘。每个订阅独立限64条未 ACK；慢消费者触发 CLIENT_TOO_SLOW 后恢复，不阻塞业务。

---

## 4. 测试怎么写

1. 业务夹具放 `tests/thread/fixtures/`，命名和正式模块一样（`foo.worker.ts` / `foo.events.ts`）——**不要往 `service/` 里塞测试探针**。
2. 编辑器/测试用的类型注册表 `tests/thread/fixture-types.ts` 要手工补一行（它只服务 tsc，不参与运行时）：
   ```ts
   export type IpcModules = ProductionModules & { foo: typeof import('./fixtures/foo.worker.ts').default; };
   export type IpcEvents = ProductionEvents & { foo: import('./fixtures/foo.events.ts').Events };
   ```
3. Electron 夹具会自动扫描 `tests/thread/fixtures/`，不用改 `build-fixture.ts`。
4. 先写会失败的断言，再改实现。

跑：

```sh
bun run test:thread               # 扫描 + tests tsc + bun test
bunx tsc --noEmit -p tsconfig.json
bun run test:thread:electron      # 真实 Electron 夹具（Port/双 renderer/Hook/大结果/退出）
bun run build:electron -- --dir   # 正式应用产物
bun tests/thread/smoke-app.ts release/mac-arm64/wali-client.app/Contents/MacOS/wali-client
```

---

## 5. 容量与错误码

**每个模块**（不是全局）：

| 维度 | 默认 | 说明 |
|---|---|---|
| worker 数 | 1 → 10 | 空闲 60 秒回收到 1 |
| 队列 | 50 项 | 满了直接拒绝提交 |
| 排队等待 | 30 秒 | 超时由 `job.result` 失败 |
| 终态缓存 | 5 分钟 / 100 条 / 4 MiB | 只存状态和结果，不存流 |
| 单任务重放窗口 | 64 条；单条256 KiB | 无额外窗口总字节上限；ACK不释放窗口 |
| 单订阅投递 | 最多64条未ACK | 过慢只隔离该订阅，随后重放/快照 |

常见错误码：

| code | 含义与处理 |
|---|---|
| `QUEUE_FULL` | 该模块队列满，稍后重试或降低并发 |
| `QUEUE_TIMEOUT` | 排队超 30 秒 |
| `ABORT_ERR` | 已取消（业务协作完成清理后） |
| `WORKER_EXIT` | 执行该请求的 worker 崩了；不会自动重跑 |
| `DISCONNECTED` | 普通调用或未发送的控制请求连接失败；活跃任务暂时断连自动观察原job，不重跑请求 |
| `PORT_NOT_READY` | 10 秒内没拿到 Port |
| `JOB_TERMINAL` | 已终态的任务不能再订阅/取消 |
| `JOB_EXPIRED` | 终态缓存已过期淘汰 |
| `JOB_PROCESS_LOST` | 恢复的 jobId 属于上一代 utility 进程 |
| `JOB_RESULT_NOT_CACHED` | 恢复成功但结果太大没缓存（>4 MiB） |
| `JOB_VIEW_DISPOSED` | Hook 已卸载还试图订阅 |
| `EVENT_TOO_LARGE` | 单条事件完整编码超256 KiB |
| `CLIENT_TOO_SLOW` | 订阅未ACK超过投递窗口；自动恢复后仍落后则明确失败 |
| `JOB_REPLAY_EXPIRED` | 所需增量已淘汰；读快照期间再次淘汰也明确失败 |
| `JOB_SNAPSHOT_UNAVAILABLE` | 该任务未提供运行中快照 |
| `JOB_SNAPSHOT_HANDLER_REQUIRED` | 前端未注册快照处理器 |
| `JOB_LISTENER_FAILED` / `JOB_SNAPSHOT_LISTENER_FAILED` | 业务状态应用失败，游标不推进 |
| `JOB_RECOVERY_TIMEOUT` | 观察/快照控制请求未在期限内完成 |
| `EVENT_WRONG_MODULE` | worker 发到了别的模块的事件名 |
| `HANDLER_ERROR` | 业务抛错（message 可能带 `CLEANUP_FAILED`） |
| `SHUTDOWN` | 应用正在退出 |

---

## 6. 常见坑

- **游离 Promise**：`void foo()` 不算在跑，槽位会立刻释放，`abort()` 也不会等它。想让它被管理就返回它。
- **`:memory:` / 进程内状态**：每个模块是独立进程，每个 worker 是独立线程；模块级变量不跨进程共享（见下一节 SQLite）。
- **同步长循环**：worker 里也算"正在跑"，但不会回到事件循环，取消请求要等循环退出才生效。定期 `await` 或检查 signal。
- **`.main.ts` 放重活**：它是单线程，会直接卡住界面和所有 IPC。
- **手动拼通道名**：不需要，也不要做。通道名由文件名 + 方法名/事件名推导，preload 和 renderer 都不用手写字符串。
- **`.events.ts` 只写了类型没有同名实现文件**：扫描器会报 orphan。
- **直接 `import { emit } from '~/electron/thread/events.ts'`**：不要。业务统一从 `~/electron/service.ts` 进；从通用 helper 间接导入会被构建器拒绝（无法判定该用 main 还是 worker 发送器）。
- **事件当完整历史用**：64条窗口只提供有界重放；窗口外用业务快照重建。结束后框架不保存流或最终快照，完整业务内容由service结果或业务读取提供。
