# 后台 thread 通道

只扩展 opt-in 分组；现有普通 IPC、`Events` 类型、main 的 `emit.*` 与 renderer 的 `desktop.* / events.*` 不变。

```ts
// service/report.ipc.ts：文件名决定分组
import { thread } from '~/electron/thread/contract.ts';
export default thread({
  async summarize(text: string) { return { length: text.length }; },
});

// service/report.events.ts
import { defineThreadEvents } from '~/electron/thread/contract.ts';
export default defineThreadEvents<{
  progress: { jobId: string; percent: number };
}>();
```

- renderer：`await desktop.report.summarize(text)`；`events.report.progress(listener)` 返回退订函数。
- worker：`import { emit } from '~/electron/thread/events.ts'`，然后 `emit.report.progress(payload)`。
- main 的原有 emitter 不接受 thread 事件分组；两端均按契约检查 payload。
- 标记须从上述标准路径具名导入（允许省略 `.ts`、可改本地别名），直接 `export default thread(...)` / `defineThreadEvents<...>()`。不要用变量、包装器、barrel 或 namespace 隐藏标记；无法识别的已导入标记会报错，不回退到 main。
- 普通 service 不得运行时导入 thread service；构建检查禁止 thread 契约经间接依赖进入 main/preload。

## 分层与生成物

`ipc.modules.gen.ts` 仅运行时导入普通 service，thread 方法只引用类型。`ipc.routes.gen.ts` 只包含路由字符串。`ipc.workers.gen.ts` 只由独立 worker 入口导入，并且每个 worker 只初始化它所属模块的惰性 loader。生成物由扫描器/构建插件维护，不提交。`dev:electron` 首次构建及 watch 重建、`build:electron` 每次构建都会重新生成；新增/删除文件、改变标记、嵌套事件目录也自动追踪，有隔离 watch 测试覆盖。

应用启动时创建一个 utilityProcess；main 只负责创建、交接 Port、原生操作和进程恢复。preload 用 `window.postMessage` transfer 交接 Port。业务请求、结果、订阅、退订及逐条事件均走 renderer ↔ utility 的 Port，不由 main 转发。获取 Port 最多等待 10 秒，超时 `PORT_NOT_READY`；没有 Electron invoke 备用业务路径。

请求 ID 属于连接。连接替换/故障拒绝旧请求，新 Port 恢复现有订阅，调用不自动重试。事件只广播给当前连接的订阅者；断线事件不缓存、不重放。renderer 刷新不停止已开始的任务。需要恢复业务状态时显式查询；进程内状态不承诺跨 worker/utility 故障保存。

## 池、队列与执行语义

原始 core/max 为 **10/20**：

- `budget = max(1, availableParallelism() - 1)`。
- `share = max(1, floor(budget / threadModuleCount))`。
- 实际 core/max = `min(10, share)` / `min(20, share)`。
- 按需创建；优先空闲 worker，随后扩容到 max，最后进入本模块队列。空闲选择使用轮询，派单后指针前移。
- 模块之间不借用 worker。全局执行许可也限制在途 handler 不超过 budget；当模块数大于 CPU 许可数时，模块仍需分享 CPU 时间。
- 每模块最多 **100** 个排队项，最长 **30 秒**；分别明确拒绝 `QUEUE_FULL` / `QUEUE_TIMEOUT`。执行开始后没有框架级硬超时。

执行位仅由 handler **返回的值/Promise** 决定。返回 Promise 就等待其完成；`void task()` 后立即返回则立即释放，可与该 worker 后续调用交错。业务必须自行 catch detached Promise 的错误，按需发失败事件。detached 工作不被调度器追踪，不延长退出等待，也不受执行许可的 CPU 限制；没有 OS CPU 百分比硬限额，更不承诺绝对零延迟。

模块顶层状态是 **每 worker 一份**，不是池共享状态。跨 worker 查询需要业务自行设计共享/持久化存储及 jobId。

## 故障与退出

- worker 崩溃：当前调用 `WORKER_EXIT`，排队任务可使用替代 worker；不重跑可能有副作用的调用。
- utility 崩溃：旧连接调用 `DISCONNECTED`，main 250ms 后重建单进程并交接新 Port；无热备、无调用重试。
- 关闭最后窗口在 macOS 也退出。停止接单，排队项 `SHUTDOWN`，最多等待返回中的 handler 自然结束 **10 秒**，随后终止 utility/剩余 worker。
- 不增加强制取消信号、事件持久化或“提交必执行”保证。

## 构建与测试

独立输出 `thread-utility.cjs` / `thread-worker.cjs`；这两个入口解包到 ASAR 外。main/preload 保留原布局。utility 从真实文件路径启动 worker。thread 业务不能依赖 Electron main-only API。

测试放在 `tests/thread/`，不在正式 service 留探针。`tests/tsconfig.json` 显式引入 Node/Bun 类型，编辑器使用独立的 fixture 类型注册表；生成类型另用真实扫描产物检查，不向正式服务注入 fixture。

```sh
bun run test:thread               # tests tsc + 单测
bun run test:thread:electron      # 真实 Electron 全生命周期，约 45 秒
bun tests/thread/package-fixture.ts
# macOS：从 ASAR 应用再次执行同一完整夹具
.pi/thread-packaged/mac-arm64/wali-thread-fixture.app/Contents/MacOS/wali-thread-fixture
bun run build:electron            # 正式 renderer + Electron + 安装包
bun tests/thread/smoke-app.ts --dev
```

完整夹具检查同步负载、Promise/void 语义、直连事件、退订、队满/30 秒超时、worker/utility 崩溃、刷新和 10 秒退出，输出实测事件间隔与 main 事件循环延迟。安装包验证为平台限定证据：macOS 测试不代表 Windows/Linux 已验收；无签名证书时产物未签名。
