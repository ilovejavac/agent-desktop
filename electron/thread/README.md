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

每模块初始 1 worker、最多 10，优先轮询复用空闲 worker，再扩容；满额后队列最多 50 项，最多等待 30 秒；多余 worker 连续空闲 60 秒回收到 1。只有 handler 的完整 Promise 结束才释放执行位，I/O 与 emit 背压均算 busy。worker 崩溃使其当前工作失败、继续处理未执行队列；未被再次使用的替补 worker 失败不会无限保活重建。不同模块不共享 worker 或按模块数平分容量。Scheduler 实例只维护所属模块的 slots/queue，没有进程内多模块 Map 或跨池调度；ready/submit 使用原生 `Promise.withResolvers`。投递成功后释放池持有的 args 引用，不等待长任务结束才释放，也不修改调用者输入。

协议分别使用请求 ID、全局唯一 jobId、连接 nonce、utility 代次、worker 执行 ID 和流 sequence/credit，不以其中一个替代另一个。jobId 携带模块和 utility 代次，main 不保存任务表。

## 任务与取消

任务在所属 utility 的 Map 中，包含 queued/running/cancelling/succeeded/failed/cancelled、执行归属、订阅及结果。成功接纳后立即返回 renderer 本地句柄；队满直接拒绝提交，排队超时由 `job.result` 失败。queued/running/cancelling 的变化同步到已有句柄的 `state`；终态经 result 通知。

取消控制绕过业务队列，定位原执行 worker。排队取消直接移除；运行中取消等待业务协作与清理。即使 worker 尚在异步加载模块，也先建立取消归属，不丢失取消请求。worker 崩溃或强制收尾不能被伪装成“已完成协作取消”；取消后清理代码抛出的真实异常也保持失败，而非一律转成 ABORT_ERR。普通取消不强杀 worker、不回滚副作用、不自动重跑。业务必须 return/await 完整工作；不追踪任意 `void` Promise。同步循环必须检查 signal 并让出事件循环，不可取消的 I/O 可能继续等待。

## 私有流与背压

- task 内 `emit` 通过异步上下文自动携带身份，仅进入该任务的 `job.events`；普通方法中的 emit 是模块广播。两者不混流，跨所属模块误发会明确拒绝。
- 提交连接收到句柄后发送激活握手；立即订阅先于激活，不依靠固定毫秒宽限。renderer 即使忙碌超过 1 秒也不丢首批事件。提交连接断开则放行任务，不等待离线消费者。
- 每任务最多 50 条、256 KiB，包括已预留、已传输而未确认消费的事件。worker 用原生 v8 序列化一次固定 payload，**先申请容量，再传已快照的数据**，等待期间修改对象/getter 不会绕过额度。不能把完整数据提前堆进 utility 的 transport/waiters。
- 所有当时有效的接收者 ACK（或退订/断开）才释放容量；等待的是传输消费能力，不是 React 绘制。每次订阅独立，重复使用同一回调也互不影响。等待容量时保存订阅身份。每个监听器还通过订阅 ACK 取得 `afterSequence` 边界，只接收之后入队的事件；序号在等待容量之前分配，因此新增监听器/退订重订均排除等待中、已预留和端口传输中的旧事件，不影响原监听器。
- 单条超过 256 KiB 报 `EVENT_TOO_LARGE`，业务应分块或使用文件引用。取消唤醒容量等待并抛出 `AbortError`/`ABORT_ERR`，不再投递后续数据。
- 无订阅者时丢弃离线事件；延后订阅、断线和刷新不重放历史。容量等待不转交 payload，业务自身保存或同时创建的大量 payload 不属于框架可约束的内存。

## 缓存与恢复

终态记录每模块最多 5 分钟、100 条、4 MiB；字节预算包含序列化记录元数据，不是整个 JS 堆的 RSS 上限。TTL 用单调时钟主动清理，不依赖下一次查询。原生 Map 按完成顺序淘汰并累计字节，命中不再全表扫描排序或反复重设定时器。只保存状态及可容纳的结果/错误，不保存流。超过 4 MiB 的最终结果仍交给当前连接；后续恢复保留真实终态、结果返回 `JOB_RESULT_NOT_CACHED`。取消后丢弃的成功返回值不会挤掉取消错误。记录淘汰报 `JOB_EXPIRED`，旧进程代次报 `JOB_PROCESS_LOST`；本地已取得结果不受淘汰影响。

`useJob(jobId)` 负责连接、后续订阅、控制和错误暴露。Hook 卸载只退订，不取消；卸载后的晚订阅明确报 `JOB_VIEW_DISPOSED`，切换 id 的首个 render 不暴露旧任务。旧连接句柄的 off/subscribe/abort 不能影响新连接恢复出的句柄；订阅失败通过 result 暴露，不静默吞掉。类型化 JobId 能推导类型，普通字符串的显式泛型只是调用者声明，不是运行时类型证明。jobId 持久化由 renderer 自行负责，缓存不跨所属 utility 崩溃或应用退出。

恢复不重放历史事件，所以“切走页面再切回来不能丢流”不能只靠恢复补齐：需要流本身跨页面存活时，把订阅与累积放到应用级模块（示例 `src/features/automation/model/session.ts` 的 `automationSession`），页面用 `useSyncExternalStore` 渲染快照；页面卸载只影响渲染，`sessionStorage` 里的 jobId 只解决 reload 后的重连。

## 窗口与验收

Windows/macOS 关闭窗口隐藏到托盘，打开窗口不重复 fork。退出菜单或 Cmd+Q 才收尾：停止接单、拒绝排队工作、协作取消运行任务，模块并行使用共同 10 秒期限（原生 AbortSignal），正常清理使用 `events.once` 等待实际 exit，不能把 stopped ACK 当作已退出；到期终止残余进程。池正常关闭也等待原生 `worker.terminate()` 的退出 Promise，排空与终止共用期限；关闭立即拒绝未完成的初始化，迟到 ready 或再次 initialize 均不能复活池。启动期间退出由 shutdown 完成清理，不作为新的初始化故障。切页、Hook 卸载、隐藏窗口均不取消任务。现有桌面端刷新拦截策略保持不变；受控 renderer 重建仍应能恢复任务。CPU、锁、内存、磁盘竞争可能影响延迟，不承诺物理零干扰。

验证：`bun run test:thread`、`bunx tsc --noEmit -p tsconfig.json`、`bun run test:thread:electron`、`bun run build:electron -- --dir`。`tests/tsconfig.json` 保留 Node/Bun 类型；生成类型通过正式生成物及隔离夹具检查。逐项要求见 `tests/thread/REVIEW.md`；平台、安装包与尚未验收项目见 `tests/thread/VERIFICATION.md`；旧 threadJobs/单 utility 结果不能替代本架构证据。
