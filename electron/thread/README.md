# 模块级进程与任务框架

## 执行边界

- `service/<name>.worker.ts` 的普通对象在**该模块专属 utilityProcess 的 worker 池**执行；`service/<name>.main.ts` 的普通对象走 Electron main 原生 IPC。两者直接 `export default { ... }`，不用 `main()`。同名不能同时存在，遗留 `.ipc.ts` 会报错而非静默忽略。
- `.main.ts` 禁止 `task(...)`：生成类型约束及注册运行时双重拒绝；`.worker.ts` 的普通方法也可直接返回业务结果，只有 `task(...)` 返回句柄。
- 同名 `.events.ts` 继承所属模块模式，保留 `export type/interface Events`（包括别名导出）。不能单独选择传输路径。
- 只生成根目录 `service.generated.ts`：默认导入为类型和纯路由，不加载业务。内部 `?main` / `?worker` 是 esbuild 按 query suffix 提供的构建视图，不是额外文件；分别提供 main 注册表与 worker 惰性 loader。TS paths 指向同一个生成文件，Vite 必须监听它的路由变化。构建检查禁止 worker 业务进入 main/preload/utility，也禁止 main 业务进入 worker；旧三份生成物由扫描器清理。
- dev 首次构建、watch、生产构建自动重扫；业务顶层代码只由对应 worker 加载，不由 utility 执行。

```ts
// service/report.worker.ts
import { task, emit } from '~/electron/service.ts';
export default {
  info: async () => ({ ok: true }),
  run: task(async (_signal: AbortSignal, input: string) => {
    await emit.report.item({ text: input });
    return input.length;
  }),
};
// service/report.events.ts
export type Events = { item: { text: string } };
```

```ts
const data = await desktop.report.info();
const job = await desktop.report.run('input'); // signal 由 worker 注入
const off = job.events.item(payload => console.log(payload));
await job.abort(); // 仅表示请求受理；result 才等待工作和清理结束
try { await job.result; } finally { off(); }
// React: useJob(job.id)；普通保存字符串用 useJob<typeof desktop.report.run>(savedId)。
```

页面只需保存控制句柄时可用 `useRef<RemoteJob | null>(null)`（`RemoteJob` 从 `@/shared/lib/ipc.ts` 导出），不必写 `Awaited<ReturnType<...>>`。业务调用得到的局部 `job` 仍自动推导结果及事件 payload 类型。

`job.result` 是原生 Promise：可 `await` 配合 try/catch，也可 `return job.result.then(success).catch(failure)`。后一种还捕获 success 抛出的异常；`then(success, failure)` 不捕获 success 的异常。`void` 仅表示不使用 Promise，不会创建线程或处理拒绝；`await` 不阻塞 UI，也不改变任务归属。页面示例返回完整 Promise 链，卸载仍只退订。

### 广播与任务事件的路径

| 来源 | 传输 | 订阅 |
|---|---|---|
| `.worker.ts` 普通方法，公共入口 `electron/service.ts` 的 emit | worker → 所属 utility → MessagePort → renderer | `events.a.item1(...)` / `events.a.item2(...)` |
| `.worker.ts` 的 task，同一 emit | 同一路径，但按 jobId 私有投递 | `job.events.item1(...)`，模块广播收不到 |
| `.main.ts` 普通方法，同一公共入口的 emit | main → webContents.send → preload → renderer | `events.a.item1(...)` / `events.a.item2(...)` |

构建器按直接导入者的文件后缀将 `~/electron/service.ts` 解析为 main 或 worker 专用实现，**不是运行时猜测，也不会把两套发送器都打入业务包**。不要从通用 helper 间接导入公共 emit（构建会拒绝）；若需共享纯业务函数，可由 .main.ts/.worker.ts 导入它并从模块文件传入 emit。main 发送器拒绝 worker 组；worker 发送器验证当前所属模块。`item1` 与 `item2` 按完整频道名独立订阅、退订，不串回调。但同名广播来自该模块的所有普通调用，不自动按调用隔离；多个任务应使用各自的 job.events。事件共用连接与事件循环，不承诺慢监听器、CPU 或 I/O 的物理零干扰。

## 进程、连接与池

main 只交接每个 renderer—模块的 MessagePort、管理 utility 生命周期及执行显式 main 方法，不逐条转发 worker 请求、结果或事件。preload 用 `window.postMessage` transfer 交给 renderer；普通返回值不会被解释为任务协议。窗口先创建，再并发 fork 全部默认模块，没有全局 ready 门槛。

初次启动失败停止重试，下一次实际使用再尝试；并发使用合并启动。正常运行的 utility 崩溃立即重建一次；未被再次使用的替补即使 ready 后又崩溃，也等待下一次使用，不形成重启循环。无热备、无旧请求重跑。Port 最长等待 10 秒，连接失败不回退到 main。

每模块初始 1 worker、最多 10，优先轮询复用空闲 worker，再扩容；满额后队列最多 50 项，最多等待 30 秒；多余 worker 连续空闲 60 秒回收到 1。只有 handler 的完整 Promise 结束才释放执行位，I/O 与后台接收 emit 的等待均算 busy。worker 崩溃使其当前工作失败、继续处理未执行队列；未被再次使用的替补 worker 失败不会无限保活重建。不同模块不共享 worker 或按模块数平分容量。Scheduler 实例只维护所属模块的 slots/queue，没有进程内多模块 Map 或跨池调度；ready/submit 使用原生 `Promise.withResolvers`。投递成功后释放池持有的 args 引用，不等待长任务结束才释放，也不修改调用者输入。

协议分别使用请求 ID、全局唯一 jobId、连接 nonce、utility 代次、worker 执行 ID 和流 cursor/订阅 token，不以其中一个替代另一个。jobId 携带模块和 utility 代次，main 不保存任务表。

## 任务与取消

任务在所属 utility 的 Map 中，包含 queued/running/cancelling/succeeded/failed/cancelled、执行归属、订阅及结果。成功接纳后立即返回 renderer 本地句柄；队满直接拒绝提交，排队超时由 `job.result` 失败。queued/running/cancelling 的变化同步到已有句柄的 `state`；终态经 result 通知。

取消控制绕过业务队列，定位原执行 worker。排队取消直接移除；运行中取消等待业务协作与清理。即使 worker 尚在异步加载模块，也先建立取消归属，不丢失取消请求。worker 崩溃或强制收尾不能被伪装成“已完成协作取消”；取消后清理代码抛出的真实异常也保持失败，而非一律转成 ABORT_ERR。普通取消不强杀 worker、不回滚副作用、不自动重跑。业务必须 return/await 完整工作；不追踪任意 `void` Promise。同步循环必须检查 signal 并让出事件循环，不可取消的 I/O 可能继续等待。

## 私有流、重放与快照

- task 内的 `emit` 通过异步上下文自动携带身份，仅进入该 job 的事件流；普通方法和 `.main.ts` 广播保持原行为。main 不逐条转发流。
- **`await emit()` 只表示 Utility 已接收编码事件并纳入该 job 的重放窗口**。它不等待消费者 ACK、React 绘制或落盘。已移除额度预申请和阻塞生产者的激活握手。
- 每个运行中 job 独立留存最近 **64 条**，淘汰最旧条目；每条 `{ channel, payload }` 完整 v8 编码不超过 **256 KiB**。没有额外的窗口总字节上限；超限报 `EVENT_TOO_LARGE`，拒绝的事件不进入窗口。无人订阅也照常留存。
- Worker 每条事件编码一次。序列化 Buffer 可能来自共享池，因此只把专属 ArrayBuffer 转移给 Utility；Utility 保留这份编码，不将重放数据转移出去。每次投递解码并由 Electron MessagePort 复制，不承诺端到端零拷贝。入队后修改原 payload 或某个消费者的副本不影响重放。
- 每个订阅最多有 64 条未确认投递。超过时停止该订阅并发送 `CLIENT_TOO_SLOW`；快订阅和业务继续。客户端自动尝试一次恢复，若同一连接再次落后则明确失败，业务可主动 `job.recover()`；不会无限重试或额外积压无界数组。ACK 只代表同步业务回调成功处理该帧，不代表 UI 已绘制。
- 游标包含 jobId、Utility generation、单调 sequence。新观察没有本地状态时从零重建，不能仅凭保存的 lastSeq 跳过历史。已有监听恢复从最后成功应用的游标继续，去重并检查连续性；普通新增监听使用当前入队边界，退订/新增不意外重演旧通知。
- 窗口外请求转向业务快照；无 provider 报 `JOB_SNAPSHOT_UNAVAILABLE`，无前端快照回调报 `JOB_SNAPSHOT_HANDLER_REQUIRED`。快照重建当前业务状态，不保证逐条重演全部历史通知。已结束的 job 释放窗口，不能承诺迟到订阅仍能获取全部事件。

```ts
// service/report.worker.ts；Snapshot 也可放在 report.events.ts 中作为纯类型
const run = task.withSnapshot<{ items: string[] }>()(async (signal, snapshot, input: string) => {
  const items: string[] = [];
  snapshot.provide(() => snapshot.capture({ items }));
  items.push(input);                 // 业务先累积权威状态
  await emit.report.item({ text: input });
  signal.throwIfAborted();
  return items.length;
});
```

`capture(value)` 同步固定快照值及其实际覆盖水位。provider 可异步返回已 capture 的值，不能伪造读取结束时的最新水位。Utility 先建立观察，控制请求直接定位正在运行该 job 的 Worker（不进普通池队列），然后交付快照并按水位重放后续事件。若读取期间后续增量再次被淘汰，报 `JOB_REPLAY_EXPIRED`，不会无限缓存或重复重试。快照读取/捕获必须对应业务一致状态；不要在修改状态与其 emit 通知之间无约束地 await。

```ts
const job = await desktop.report.run('hello');
const offSnapshot = job.snapshots(snapshot => store.replace(snapshot));
const offItem = job.events.item(item => store.append(item));
// 先同步注册所有快照/事件处理器，再等待其他异步工作。
```

监听器同步更新业务存储，再由存储安排按帧 UI 通知。回调抛错会设置 `job.recoveryError`，不推进已应用游标、不 ACK；修复业务应用逻辑后用 `job.recover()` 请求快照重建。不要把异步业务工作隐藏在 void 回调中并将其视为已应用。

64 × 256 KiB 是最多 16 MiB 的留存编码预算，不是进程 RSS 上限；业务累计数据、传输副本、解码对象、GC 及主动并发创建的 payload 都可能占额外内存。不新增“100 个并发 emit 就拒绝”的入口策略，也不承诺无限并发无损吞吐。上游模型接收/过载、会话状态和持久化由 service 负责，框架不保存完整聊天历史。

## 缓存与恢复

终态记录每模块最多 5 分钟、100 条、4 MiB；字节预算包含序列化记录元数据，不是整个 JS 堆的 RSS 上限。TTL 用单调时钟主动清理，不依赖下一次查询。原生 Map 按完成顺序淘汰并累计字节，命中不再全表扫描排序或反复重设定时器。只保存状态及可容纳的结果/错误，不保存流。超过 4 MiB 的最终结果仍交给当前连接；后续恢复保留真实终态、结果返回 `JOB_RESULT_NOT_CACHED`。取消后丢弃的成功返回值不会挤掉取消错误。记录淘汰报 `JOB_EXPIRED`，旧进程代次报 `JOB_PROCESS_LOST`；本地已取得结果不受淘汰影响。

`job.state` 只反映 queued/running/cancelling/succeeded/failed/cancelled；`job.connection` 单独反映 connected/reconnecting/recovering/failed，`job.recoveryError` 暴露恢复问题。暂时断连保留 result Promise、监听和已应用游标，自动重建 Port 后 watch 原任务并恢复订阅。不会重放 task 提交或 abort 等副作用请求。连接/控制恢复有 10 秒明确超时出口，旧端口、订阅 token 的迟到消息不能操作新订阅。后台代次丢失、过期等使 result 明确拒绝，但不会伪造业务 failed 状态。

流应用/快照恢复失败可独立于任务结束：在线任务仍可能返回真实 result。断连期间完成则恢复真实终态；缺少的业务内容由 service 的结果或业务读取提供。框架不缓存最终业务快照。automation 页面调用普通 `automation.stream`，只根据 item 事件累计内容，result 仅用于核对条数和耗时，不据此生成缺失条目。`automation.simulate` 保留为独立的快照示例；两者都不在终态保存历史数组，示例不新增磁盘持久化。

`useJob(jobId)` 暴露句柄、恢复错误与状态变化。Hook 卸载只退订自身事件/快照观察，不取消；晚订阅报 `JOB_VIEW_DISPOSED`。同一客户端的原句柄跨暂时断连保持身份，重复 off 不会解除其他监听。JobId 的结果/事件/快照类型贯通生成契约；普通字符串的显式泛型仅是调用者声明，不能证明运行时类型。

automation 应用级 session 按 jobId 保存 A/B 的数据与订阅，页面通过 `useSyncExternalStore` 分别观察任务状态、条数、数据块列表和每个 64 条块。事件立即累积，按帧发布缓存不可变快照；控制区不订阅流数组。切页不取消、不停止接收，重新观察可同步读到最新状态，不依赖 RAF 执行。页面不注册快照回调，也不通过 sessionStorage 恢复旧任务；Renderer 重建后重新开始。原句柄暂时断连仍可自动重连，窗口外缺失明确报告，后台丢失由用户手动重新开始。

## 窗口与验收

Windows/macOS 关闭窗口隐藏到托盘，打开窗口不重复 fork。退出菜单或 Cmd+Q 才收尾：停止接单、拒绝排队工作、协作取消运行任务，模块并行使用共同 10 秒期限（原生 AbortSignal），正常清理使用 `events.once` 等待实际 exit，不能把 stopped ACK 当作已退出；到期终止残余进程。池正常关闭也等待原生 `worker.terminate()` 的退出 Promise，排空与终止共用期限；关闭立即拒绝未完成的初始化，迟到 ready 或再次 initialize 均不能复活池。启动期间退出由 shutdown 完成清理，不作为新的初始化故障。切页、Hook 卸载、隐藏窗口均不取消任务。现有桌面端刷新拦截策略保持不变；受控 renderer 重建仍应能恢复任务。CPU、锁、内存、磁盘竞争可能影响延迟，不承诺物理零干扰。

验证：`bun run test:thread`、`bunx tsc --noEmit -p tsconfig.json`、`bun run test:thread:electron`、`bun run build:electron -- --dir`。`tests/tsconfig.json` 保留 Node/Bun 类型；生成类型通过正式生成物及隔离夹具检查。逐项要求见 `tests/thread/REVIEW.md`；平台、安装包与尚未验收项目见 `tests/thread/VERIFICATION.md`；旧 threadJobs/单 utility 结果不能替代本架构证据。
