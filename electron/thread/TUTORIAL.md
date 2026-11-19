# 编码指南：在这套框架里写前后端通信

只讲 **怎么写代码**。原理和取舍看 [README.md](./README.md)，验收记录看 [REVIEW.md](../../tests/thread/REVIEW.md)。

---

## 0. 先记住三件事

1. 你的业务代码跑在 **worker 线程**里，不在 UI 线程，也不在 Electron main。
2. 前端调 `desktop.<模块>.<方法>()`，请求和结果通过 **MessagePort 直连**，不经过 main。
3. 一个方法只有两种形态： **普通方法**（一问一答）或 **task**（流式、可取消、有句柄）。

```
renderer (React)
  │  desktop.report.summary()      ← 普通方法：await 到结果
  │  desktop.report.generate()     ← task：立刻拿到 job 句柄
  │  job.events.progress()         ← 任务私有事件
  ▼  MessagePort（直连，不经过 main）
shared utilityProcess
  ├─ worker 1 ─┐
  ├─ worker 2  ├─ 每个 worker：要么跑 1 个普通函数，要么跑最多 4 个 task
  └─ worker 3..12 ┘
```

### 容量（`electron/thread/pools.ts`）

| 项           | 值                    | 说明                          |
|--------------|-----------------------|-------------------------------|
| 常驻 worker  | 3                     | 空闲也保留，首次调用零冷启动  |
| worker 上限  | 12                    | 满载才起，空闲 60s 回收       |
| 普通函数并发 | **10**                | 一个 worker 只跑一个普通函数  |
| task 并发    | **40**                | 10 个 worker × 每 worker 4 个 |
| 队列         | 50 个，等 30s         | 超了报 `QUEUE_FULL`           |
| 单条事件     | ≤ 256 KiB             | 超了报 `EVENT_TOO_LARGE`      |
| 任务重放窗口 | 最近 64 条 / 总 8 MiB | 大事件只留 32 条              |

所有 `.worker.ts` 默认共用 `shared` 池；`highlight` 独立成池（常驻 1、上限 2），测试夹具 `probe` / `stream` 也单独成池。

---

## 1. 文件放哪、叫什么

| 文件                       | 跑在哪                                | 前端怎么用                                           |
|----------------------------|---------------------------------------|------------------------------------------------------|
| `service/<name>.worker.ts` | 所属池的 worker 线程（默认 `shared`） | `desktop.<name>.<方法>()`                            |
| `service/<name>.main.ts`   | Electron main                         | `desktop.<name>.<方法>()`                            |
| `service/<name>.events.ts` | 只有类型，没有代码                    | worker 里 `emit` 发，前端 `events` / `job.events` 收 |

规则：

- `<name>` 小写字母开头，只能含小写字母、数字、连字符
- 同一个 `<name>` 不能同时有 `.main.ts` 和 `.worker.ts`（扫描器直接报错）
- `.events.ts` 必须有一个同名的实现文件，否则报 orphan
- 加完文件跑一次 `bun run dev` 或 `bun scripts/electron/ipc-scan.ts`，重新生成 `service.generated.ts`（`dev` / `build`
  会自动跑）

---

## 2. 普通方法：一问一答

### 2.1 写实现

```ts
// service/report.worker.ts
export default {
    // 直接返回业务结果；参数和返回值都会推导到前端
    async summary(id: string): Promise<{ id: string; lines: number }> {
        const rows = await db.all('select * from report where id = ?', id);
        return { id, lines: rows.length };
    },

    // 普通方法里也可以 emit，走「模块广播」
    async refresh(): Promise<void> {
        await rebuild();
        await emit.report.updated({ at: Date.now() });
    },
};
```

### 2.2 前端调用

```tsx
import { desktop } from '@/shared/lib/ipc.ts';

const info = await desktop.report.summary('r-1');   // 类型自动推导
```

要点：

- 返回值会走 **两次结构化克隆**（worker → utility → renderer）。传 ID、传数组，别传整条大记录。
- 抛错会被压成 `{ code, message }` 再重建：自定义错误类、`cause`、堆栈都过不去，只有 `code` 和 `message` 能到前端。

---

## 3. task：流式 / 长任务 / 可取消

### 3.1 三条硬规则

```ts
// service/report.worker.ts
import {task, emit} from '~/electron/service.ts';

export default {
    generate: task(async (signal: AbortSignal, text: string, count: number): Promise<number> => {
        for (let index = 0; index < count; index++) {
            signal.throwIfAborted();          // ① 同步循环必须自己查
            await parse(text, index);
            await emit.report.progress({index, text});   // ② 只发给这个 job
        }
        return count;                          // ③ 必须 return/await 完整工作
    }),
};
```

1. **第一个参数是框架注入的 `AbortSignal`**，调用时不要自己传。
2. **同步循环里必须 `signal.throwIfAborted()`**：不回到事件循环就收不到取消。
3. **必须 `return` 或 `await` 完整的工作**。写成 `void (async () => {...})()` 然后立刻返回，框架会认为任务已结束：事件和结果都会丢，worker
   也可能被回收。

### 3.2 写法必须是扫描器认得的形态

task 方法在 **构建期静态识别**（写进 `service.generated.ts` 的 `taskMethods`），只有两种写法能认出来：

```ts
export default {run: task(async () => 1)};                 // ✅ 内联
const run = task(async () => 1);
export default {run};      // ✅ 先定义再引用

const run = makeTask();
export default {run};               // ❌ 工厂函数返回的认不出来
```

第三种写法下，这个方法会被当成普通方法投递，运行时报：

```
code: TASK_ID_REQUIRED
message: task(...) 被当成普通调用：检查该模块的 task 是否被扫描器识别……
```

### 3.3 写事件契约

```ts
// service/report.events.ts
export type Events = {
    progress: { index: number; text: string };
    finished: { total: number };
};
```

必须是 `export type Events` / `export interface Events` / `export type { X as Events }`。没有运行时标记。

### 3.4 前端拿句柄

```tsx
const job = await desktop.report.generate('hello', 100);   // 立刻返回，不等工作结束

const offs = [
    job.events.progress(p => setItems(prev => [...prev, p])),
    job.events.finished(p => setTotal(p.total)),
];

try {
    const total = await job.result;        // 真正结束（含清理）才 resolve
} catch (cause) {
    if ((cause as { code?: string }).code === 'ABORT_ERR') { /* 用户取消 */ }
} finally {
    for (const off of offs) off();         // 一定要退订
}

await job.abort();   // 只表示「受理取消」；要等结束仍然 await job.result
```

`job` 上还有：

| 成员                            | 用途                                                                  |
|---------------------------------|-----------------------------------------------------------------------|
| `job.id`                        | 存起来，刷新后 `useJob` 恢复用                                        |
| `job.state`                     | `queued \| running \| cancelling \| succeeded \| failed \| cancelled` |
| `job.connection`                | `connected \| reconnecting \| recovering \| failed`                   |
| `job.recoveryError`             | 恢复失败的明确原因                                                    |
| `job.abort()` / `job.recover()` | 取消 / 从业务快照重建（不会重跑任务）                                 |
| `job.snapshots(fn)`             | 订阅业务快照                                                          |

---

## 4. 两条事件通道，别搞混

| 你在哪 emit                          | 谁收得到         | 前端写法                     |
|--------------------------------------|------------------|------------------------------|
| `task` 内部 `emit.report.progress()` | **只有这个 job** | `job.events.progress(...)`   |
| 普通方法里 `emit.report.updated()`   | 该模块所有订阅者 | `events.report.updated(...)` |

```tsx
import { events } from '@/shared/lib/ipc.ts';

const off = events.report.updated(p => setAt(p.at));
```

- 两条通道用同一个 `.events.ts` 契约，但投递路径不同，互不影响。
- 同一个事件被多个组件订阅时，`ipc.ts` 内部做了引用计数，只向 preload 注册一个监听。
- 一个模块 **不能** emit 别的模块的频道：会抛 `EVENT_WRONG_MODULE`。
- 模块级定时器（模块加载时 `setInterval`）里 emit **没有调用上下文**，同样会失败。后台推送要挂在某个调用或任务里。

---

### 普通函数的广播什么时候用

它是「 **一次调用，多个订阅者**」的通道，典型场景：

```ts
export default {
    // 命令 + 通知：保存完让所有打开这个模块的视图刷新
    async save(input: Input): Promise<void> {
        await db.write(input);
        await emit.report.saved({ id: input.id });     // 前端 events.report.saved(...)
    },

    // 启动一次，之后后台推送：定时器在调用内创建，上下文会被继承
    async startWatch(): Promise<void> {
        setInterval(() => { void emit.report.tick({ at: Date.now() }); }, 1000);
    },
};
```

两条边界，都实测过：

- **在调用内创建的定时器/监听器可以 emit**。`AsyncLocalStorage` 会把上下文传给之后创建的异步资源，所以 60ms 后的回调里
  emit 依然成功。
- **模块加载时创建的定时器不行**（`import` 那一刻没有调用上下文），emit 会被 `EVENT_WRONG_MODULE` 拒绝。

还有一个坑： **空闲 60s 后 worker 会被回收**，挂在它上面的定时器随之消失。要长期后台推送，用 task（占着 worker
不被回收），别用普通方法里的定时器。

和 task 的分工：

|               | 普通函数广播 | task 事件            |
|---------------|--------------|----------------------|
| 订阅者        | 任意多个     | 只有这个 job         |
| 有句柄/可取消 | 没有         | 有                   |
| 有重放窗口    | 没有         | 64 条 / 8 MiB        |
| 适合          | 状态变更通知 | 流式数据、长任务进度 |

### 为什么共享 worker 里 emit 也不会串

一个 worker 同时服务多个模块、多个任务，靠三层隔离：

| 层          | 机制                                     | 作用                                             |
|-------------|------------------------------------------|--------------------------------------------------|
| worker 内部 | `moduleContext`（AsyncLocalStorage）     | 决定这条 emit 属于哪个模块 → 频道名不会错        |
| worker 内部 | `executionContext`（AsyncLocalStorage）  | 决定这条 emit 属于哪个 job → `jobId` 不会错      |
| utility     | `tasks.get(jobId)` + `execution id` 校验 | 事件只会进对应任务的窗口，进错直接 `JOB_EXPIRED` |
| renderer    | `jobId` + `subscriptionId` 双重校验      | 只投给订阅了这个任务的组件                       |

`await` 之后上下文依然正确——AsyncLocalStorage 跟着异步链走，不需要手工传参。

实测（都挤在 **一个** worker 上）：

- 两个模块的 task 各发 20 条 → 各自只收到自己的 20 条、序号连续、频道分别是 `m1:item:events` / `m2:item:events`，零串流。
- 40 个 **普通函数**在同一 tick 提交广播（m1/m2 各 20 个）+ 2 个 task 同时跑：普通函数 **同时只有 10 个在跑**（
  `active: 12` = 10 普通 + 2 task，`queued: 30`），每个 worker 串行承接约 4 个。结果广播各 20 条落在自己的频道，任务事件各 10
  条， **广播里混入任务事件 0 条、任务流里混入广播 0 条**。
- 普通函数的广播没有 jobId，靠 `channel` 路由：worker 按 `moduleContext` 生成频道名，utility 只投给订阅了该频道的连接，renderer
  侧 `events.<模块>.<事件>` 按频道名首段选连接。

一个模块想 emit 别人的频道会被直接拒绝：

```
code: EVENT_WRONG_MODULE
```

---

## 5. 流式 UI 的推荐写法

不要在组件里直接累加事件。用模块级 store + `useSyncExternalStore`：

```ts
// model/session.ts
const jobs = new Map<string, { items: Item[]; listeners: Set<() => void> }>();

export async function start() {
    const job = await desktop.report.generate('hello', 100);
    const entry = { items: [] as Item[], listeners: new Set<() => void>() };
    jobs.set(job.id, entry);
    job.events.progress(item => {
        entry.items.push(item);
        for (const notify of entry.listeners) notify();
    });
    return job.id;
}

export function subscribe(id: string, notify: () => void) {
    const entry = jobs.get(id)!;
    entry.listeners.add(notify);
    return () => entry.listeners.delete(notify);
}
```

```tsx
const items = useSyncExternalStore(
    notify => subscribe(id, notify),
    () => jobs.get(id)!.items,
);
```

好处：切页不取消任务、回来还能读到最新状态；高频事件不会每条都触发一次 React 渲染。

---

## 6. 刷新 / 断线后的恢复

**切页、关窗口、刷新都不取消任务**——任务属于应用，页面只负责退订。

```tsx
useEffect(() => {
    const offs = [job.events.progress(listener)];
    return () => { for (const off of offs) off(); };
}, [job]);
```

刷新后用 `useJob` 重新接上原任务（不重新提交）：

```tsx
import { useJob } from '@/shared/lib/use-job.ts';

sessionStorage.setItem('reportJobId', job.id);   // 持久化由你自己负责
const { job, error } = useJob<typeof desktop.report.generate>(sessionStorage.getItem('reportJobId'));
```

- `useJob(job.id)`（带类型的 `JobId`）能推导结果和事件类型；传普通字符串时必须给显式泛型。
- 卸载后晚到的订阅会抛 `JOB_VIEW_DISPOSED`。
- 暂时断连会保留原 result Promise 并自动重连；后台代次丢失会明确报 `JOB_PROCESS_LOST`。

### 需要重建中间状态时用业务快照

```ts
run: task.withSnapshot<{ items: string[] }>()(async (signal, snapshot, text: string) => {
    const items: string[] = [];
    snapshot.provide(() => snapshot.capture({items}));
    items.push(text);
    await emit.report.progress({index: 0, text});
    signal.throwIfAborted();
    return items.length;
})
```

```tsx
const offSnapshot = job.snapshots(value => store.replace(value));
const offEvent = job.events.progress(item => store.append(item));
```

先同步注册快照与事件处理器，再等其他异步工作。没有 provider 或没有前端快照处理器会得到明确错误，不会静默丢数据。

---

## 7. main 模块（原生能力）

```ts
// service/tray.main.ts
import { tray } from 'electron';

export default {
    isSupported(): boolean { return Boolean(tray); },
};
```

- 直接 `export default { ... }`，没有 `main(...)` 包装。
- **只能写普通方法**，`task(...)` 会在编译期报错、运行时也拒绝。
- 走 `ipcRenderer.invoke` → `ipcMain.handle`，在 Electron main 里执行：只放窗口/托盘/对话框这类 **短操作**，耗时的放
  `.worker.ts`。

---

## 8. 容量与错误码

| 错误码                             | 触发条件                             | 怎么处理                      |
|------------------------------------|--------------------------------------|-------------------------------|
| `QUEUE_FULL`                       | 队列已满（50）且该类并发已满         | 退避重试，或减少并发          |
| `QUEUE_TIMEOUT`                    | 排队超过 30s 没轮到                  | 同上                          |
| `ABORT_ERR`                        | 任务被 `abort()` 且业务配合退出      | 正常路径，不当错误上报        |
| `WORKER_EXIT`                      | worker 崩溃，该 worker 上的任务失败  | 重试即可；框架会自动补 worker |
| `WORKER_START`                     | 新 worker 起不来                     | 检查内存/句柄                 |
| `CLONE_ERROR`                      | 参数无法结构化克隆（函数、DOM 等）   | 业务 bug，只传可克隆数据      |
| `TASK_ID_REQUIRED`                 | task 被当普通方法调用                | 检查 task 写法（见 3.2）      |
| `EVENT_TOO_LARGE`                  | 单条事件编码后 > 256 KiB             | 切块发送，或只发进度          |
| `EVENT_WRONG_MODULE`               | emit 了别的模块的频道 / 无调用上下文 | 检查频道名与调用位置          |
| `JOB_EXPIRED` / `JOB_PROCESS_LOST` | 任务记录过期 / 后台代次丢失          | 让用户重新发起                |
| `NOT_DESKTOP`                      | 浏览器里直接跑（没有 Electron 壳）   | 用 `bun run dev:electron`     |

---

## 9. 常见坑

1. **task 里 `void` 一个 Promise**：框架认为任务已结束，事件丢失、worker 可能被回收。必须 `await`。
2. **同步死循环不查 signal**：取消请求进不来，只能等它跑完。
3. **把大对象当返回值**：worker → utility → renderer 克隆两次。传 ID 或精简结构。
4. **在 `.worker.ts` 顶层放可变状态**：同一个池里一个 worker 会服务多个模块，且同一模块的多次调用可能落到不同 worker。
   `let cache = {}` 这类状态会各算各的；要么放模块外，要么单独成池并 `maxWorkers: 1`。
5. **在 worker 里碰 `document` / `window`**：没有。用 Node 能力（`node:fs`、`node:sqlite`）。
6. **忘了退订**：`job.events.x()` / `events.x.y()` 都返回退订函数，必须在 cleanup 里调用。
7. **在 `.main.ts` 里写长任务**：会卡住整个应用（main 是单线程，还负责窗口和 IPC）。
8. **以为 `abort()` 会立刻停**：它只是受理；业务要在循环里检查 signal，`await job.result` 才等到真正结束。
9. **给事件发超 256 KiB 的 payload**：报 `EVENT_TOO_LARGE`，事件被丢弃且不进窗口。
10. **模块加载时（`import` 那一刻）创建的定时器里 emit**：没有调用上下文，报 `EVENT_WRONG_MODULE`。调用内创建的定时器没问题，但注意
    worker 空闲 60s 会被回收，定时器跟着消失。
11. **改了 `service/` 但没重新生成**：前端类型对不上，先跑 `bun scripts/electron/ipc-scan.ts`。
12. **手改 `service.generated.ts`**：它是生成物，下次扫描会被覆盖。

---

## 10. 测试怎么写

```ts
// tests/thread/xxx.test.ts
import { test, expect } from 'bun:test';
import { Scheduler } from '../../electron/thread/pool.ts';

// 1) 纯逻辑：直接 new TaskStream / TaskTable 断言契约
// 2) 真实 worker：esbuild 打包 electron/thread/worker.ts，用 Scheduler 驱动
// 3) 端到端：tests/thread/electron-main.ts + renderer.ts（bun run test:thread:electron）
```

- 单元/集成：`bun run test:thread`
- 真实 Electron：`bun run test:thread:electron`
- 类型：`bunx tsc --noEmit -p tsconfig.json`

写新模块时至少补一条「真实 worker」用例，验证事件不串、取消能生效、结果类型正确。
