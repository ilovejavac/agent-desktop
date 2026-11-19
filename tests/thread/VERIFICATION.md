> automation 默认流程现改为普通 `automation.stream` + Renderer 模块级
>
store：不注册快照、不恢复旧sessionStorage身份、不按最终结果生成条目。保留simulate快照示例及其原生恢复测试。102项/320断言、生产tsc、Electron均退出0；普通页面重挂载从8条到279条再到1000条，线上订阅仍为1；A取消/B完成500。日志
> `/tmp/wali-plain-unit.log`、`/tmp/wali-plain-types.log`、`/tmp/wali-plain-electron.log`。

> automation 页面可读性改版：新增发送节奏、真实卸载结果组件、快照恢复计数。Worker 的 produce
> 为普通task且不累计历史，simulate显式提供业务快照。102项测试/320断言、生产tsc和Electron夹具均退出0；新增原生断言确认隐藏视图继续累计、重挂载不请求快照。日志
> `/tmp/wali-page-unit.log`、`/tmp/wali-page-types.log`、`/tmp/wali-page-electron.log`。

> 2026-09-27 参数调整：当前每任务窗口为 **64条**、单条完整编码上限 **256 KiB（262144字节）**；单订阅未ACK投递上限同步为64，窗口最大编码量16
> MiB。终态缓存仍为5分钟/100条/4 MiB。下方100条/512KiB及相关实测数值属于调整前记录。

本次参数调整复验：`bun run test:thread` 102通过/320断言、生产TypeScript检查、`bun run test:thread:electron`
均退出0。原生慢订阅扣住64个ACK后恢复；二次重放完整编码262144字节（payload262076），超限1字节明确拒绝。日志
`/tmp/wali-64-unit.log`、`/tmp/wali-64-types.log`、`/tmp/wali-64-electron.log`。本次未重新打包，下面的打包证据属于调整前版本。

# 任务私有流迁移：最终验证（2026-09-27）

本节是最终实现的实测结果。下方原验证记录为历史，旧背压/无重放/activation描述及81项测试数量不代表当前实现。需求映射见
REVIEW.md，参考源码与红测见 STREAM-MIGRATION.md。

## 最终代码命令

环境：本机 macOS arm64，Electron 44.4.3。以下四项均实际执行并退出0：

| 命令                                 | 结果                                                                                        | 原始日志                       |
|--------------------------------------|---------------------------------------------------------------------------------------------|--------------------------------|
| `bun run test:thread`                | 102 pass / 0 fail / 320 assertions，17文件；包括 tests 类型检查                             | `/tmp/wali-final-unit.log`     |
| `bunx tsc --noEmit -p tsconfig.json` | 通过，无诊断                                                                                | `/tmp/wali-final-types.log`    |
| `bun run test:thread:electron`       | fixture构建和类型检查通过；真实Worker/Utility/MessagePort/Renderer夹具 THREAD_ELECTRON_PASS | `/tmp/wali-final-electron.log` |
| `bun run build:electron -- --dir`    | 生产构建与macOS arm64目录打包完成，产物 `release/mac-arm64/wali-client.app`                 | `/tmp/wali-final-build.log`    |

上述是测试日志路径，不是新增的框架缓存或业务持久化。构建仍提示大chunk和缺少Developer ID签名证书；产物未签名。Electron开发夹具出现CSP/React
DevTools提示，不据此声称生产安全或签名验收完成。

补充执行 `bun tests/thread/smoke-app.ts release/mac-arm64/wali-client.app/Contents/MacOS/wali-client`，退出0（
`/tmp/wali-final-smoke.log`）：正式包任务 succeeded/value=1，`DESKTOP_RELOAD_BLOCKED true`，
`APP_SMOKE finished=true/code=0`。`git diff --check` 通过。

## 本轮原生证据

- `DUAL_AUTOMATION`：A取消、B成功500条，B无关控制区因A流产生的额外渲染0；不同内容、切换、独立取消通过。
- `LIVE_RECONNECT`：同一任务/结果句柄从25条恢复至300条，快照0次；连续、无重复，未重发任务。
- `SLOW_CONSUMER`：仅慢任务扣住100个ACK，恢复协议共2次（初订阅+恢复），慢/快任务各600条完整接收；生产者及另一个消费者不等待慢订阅。
- `SNAPSHOT_REFRESH`：真实Renderer重建，初始快照270条，随后1730条增量，共2000条严格衔接；业务持续emit。
- `RECOVERY_BOUNDARIES`
  ：没有provider返回JOB_SNAPSHOT_UNAVAILABLE；读取快照期间再次淘汰返回JOB_REPLAY_EXPIRED；完整编码512KiB+1返回EVENT_TOO_LARGE。
- `NATIVE_BINARY_REPLAY`：完整编码524288字节（payload524220字节），双Renderer重放；原payload变更及首接收者变更未破坏留存，ArrayBuffer未被二次转移导致detached。
- 实际Worker崩溃返回WORKER_EXIT；实际Utility SIGKILL后普通调用DISCONNECTED、活跃job为JOB_PROCESS_LOST，不自动重跑或伪造任务成功。
-
兼容夹具继续覆盖原生main订阅、普通广播、Hook状态与卸载、页面重挂载、双Renderer、大结果、模块隔离、队列压力及退出。3个独立模块utility；排队超时30005ms；共同退出10014ms。main最大观测延迟13.21ms，仅是本轮样本。

单元测试另覆盖：每job独立100条、无人订阅仍保留、150并发emit不设额外入口拒绝、满池快照控制不排队、异步capture固定cut、游标身份/代次/连续性、旧帧与旧token隔离、断连期间成功/失败/取消、缓存过期/大结果、监听抛错或返回Promise不得ACK、恢复期间新增监听不接旧重放、不可变块快照及RAF未执行时读取/完成。

## 覆盖限制

未在Windows运行；本轮没有人工点击macOS原生托盘菜单或键盘退出，没有验证签名、公证、DMG/NSIS安装。终态TTL使用受控时钟验证，没有等待真实5分钟。没有把窗口50MiB编码预算解释为进程RSS上限，没有对无限并发业务payload或任意模型服务做吞吐保证。历史ASAR/闲置60秒结果保留在下方，不能替代本轮未重跑的专项。任务崩溃后恢复执行与业务持久化不在本次范围。

---

## 以下为迁移前验证归档（非当前流协议）

# 新架构复核与验证记录

环境：macOS arm64、Electron 44.4.3、Bun 1.3.14。逐项 Tasks / Acceptance / Necessary constraints
对照见 [REVIEW.md](./REVIEW.md)。

**本机自动化与全平台人工验收分开记录，不能勾选“全平台全部验收”。** 最新改动不沿用旧测试计数。

## 最新轮：automation 页面切页续流（应用级 session）

当次源码在下方「提交前复核：Hook 状态与原生重复订阅」之后，两轮数值不能互相替代。

问题：automation 页面点「发送」后切走再切回，数据流丢失。根因：订阅与累积是页面组件状态（`useRef`/`useState`），卸载就是摘订阅丢条目；
`job.id` 虽然写进 `sessionStorage`，但挂载时没有任何恢复代码（该页面从不使用 `useJob`）。

- 修复：订阅与累积上移到应用级 `automationSession`（`src/features/automation/model/session.ts`），持有 job 控制、
  `job.events.item/done` 与条目数组，页面只 `useSyncExternalStore` 渲染快照。`sessionStorage` 的 jobId 只负责 reload
  重连——框架恢复不重放事件，所以离场期间的条目必须由这个缓冲负责。
- 红测先复现：真实 Electron 里挂载页面→点发送→收到 2 条→卸载→离场 700ms→重挂载，得到
  `page remount lost the stream: 0 -> 0 (状态：idle)`。
- 修复后新增 `PAGE_REMOUNT` 回归：断言 100 条、首条 `#000`、末条 `#099`，且重挂载不重复订阅（离场期间产生的条目必须还在）。
- 原始日志：开发 `.pi/tasks/01a0d98c-ca87-71ed-8788-c08dac401828-71667/ba046463b.output`；ASAR
  `.pi/tasks/01a0d98c-ca87-71ed-8788-c08dac401828-71667/b3571a675.output`。
- 开发/ASAR 两种形态均 `EXIT=0`、`THREAD_ELECTRON_PASS packaged=false/true`：
  `PAGE_REMOUNT { before:2, atReturn:24/25, after:100, subscriptions:2 }`、
  `PENDING_PAGE_UNMOUNT { subscriptions:2, result:100 }`、Hook
  `received=2/result=30/lateSubscriptionRejected=true/wrongIdentity=0`、
  `hookStates=[queued,running,cancelling,cancelled]`、原生订阅 `before=2/after=3`、双 renderer `detached=4/remaining=69`
  、刷新 `replay=0/taskResult=30`、`WORKER_EXIT`、`DISCONNECTED`、排队超时 30,002ms / 30,003ms、共同退出 10,006ms /
  10,006ms、启动中关闭 ACK。
- 压力（两种形态）：接纳60/队满80，stream 33条、间隔20–23ms；probe workers=10/active=10、queued 49→…→10；另两模块独立 PID
  与池。main 最大延迟开发12.18ms、ASAR13.27ms，仅观测样本，不是上界。
- `bun run test:thread` **81项/227断言/0失败**；正式源码、tests、实际生成物与隔离 Electron fixture 的 TypeScript 均通过；
  `bun run build`（扫描+tsc+vite build）退出0，仅原有大 chunk 与缺签名证书提示；`git diff --check` 干净。
- 语义变化：`PENDING_PAGE_UNMOUNT` 的“页面自己新增订阅”不再是 0 而是应用级 session 的 2
  条（item+done）——订阅属于应用而非页面，这正是切页不丢流的前提。“卸载只退订”的旧描述只适用于 `useJob` 组件，不适用于本页。
- 本轮 ASAR 运行仍出现 `sandbox_extension_issue_file failed ... (Operation not permitted)` 系统提示，原因未定位，不据此宣称修复。

---

## 提交前复核：Hook 状态与原生重复订阅

本次直接核对当前后缀式架构、运行时与生成代码，不回退到旧 `main({...})` 方案。发现两项真实缺陷，先在 Electron 中复现再修复：

- Hook 只渲染 `[queued, cancelled]`，没有随实际 running/cancelling 刷新；补上本地状态订阅和清理。
- main 事件重复注册同一个回调时 before=1/after=1（期望2/3），退订一个影响另一个；改为每次注册独立身份。

红测日志：`.pi/tasks/01a0d2fb-ef46-7107-905b-4d9b3dcac58c-28120/bb84181ff.output`。

修复后复验日志：`.pi/tasks/01a0d2fb-ef46-7107-905b-4d9b3dcac58c-28120/b99222f06.output`。

- `test:thread`： **81 项、227 次断言、0 失败**；正式源码及隔离夹具 TypeScript 通过。
- 开发 Electron 和 ASAR 两种形态都观察到 `hookStates=[queued,running,cancelling,cancelled]`、原生订阅计数
  `before=2/after=3`；已有首批事件、恢复、双 renderer、故障、队列等回归通过。
- 队列超时 30,003ms / 30,002ms；共同退出 10,010ms / 10,007ms（观测值，不是零调度误差保证）。
- `build:electron -- --dir` 和正式未签名应用冒烟通过：task succeeded/value=1，刷新拦截、隐藏窗口保持。
- **串行复验整体退出1，不宣称全部命令通过**：最后的 `smoke-app.ts --dev` 因现有开发实例持有单实例锁，子 Electron 退出0但
  finished=false。本次未关闭用户开发实例，也未把该检查报通过；后续 idle 检查需单独记录。
- 补跑 `idle-production.ts` 与 `git diff --check` 退出0：63,008ms，A 从10回收到1且 I/O 仍 active=1，B 保持1。日志：
  `.pi/tasks/01a0d2fb-ef46-7107-905b-4d9b3dcac58c-28120/b630c9b82.output`。
- 用户确认提交时再次执行 `test:thread`（81项/227断言/0失败）和正式源码 tsc，均通过。期间并发新增的应用级 `automationSession`
  与页面依赖一起提交，但此前 Electron/ASAR 证据不覆盖这次页面订阅归属调整；旧 `pendingPageUnmount`
  的“卸载后新增订阅为0”断言需要按应用级订阅语义另行更新和实测，不能当成新页面已验收。
- LSP 检查6个本次修改文件，3个确认干净、3个 inconclusive，无已报告错误；完整 CLI tsc 才是类型检查证据。
- 仍有大 chunk、缺签名证书提示；本次再次出现 `sandbox_extension_issue_file ... Operation not permitted`
  ，没有把它隐藏或宣称已修复。Windows、原生 GUI 菜单/快捷键与签名安装等下方缺口继续保留。

## 归档轮：.main.ts / .worker.ts 与统一 emit

- 业务直接导出对象：`.main.ts` 走原生 main IPC，`.worker.ts` 走模块级 utility/worker；删除 `main()`。同名双文件与旧
  `.ipc.ts` 均被扫描器明确拒绝，`.events.ts` 继承所属模块。
- 业务只从 `~/electron/service.ts` 导入 `emit` / `task`。esbuild 按 **直接导入者文件后缀**选择 `service-main.ts` 或
  `service-worker.ts`：前者用 native 事件，后者用 worker 消息；main 拒绝 worker 组，worker 检查 workerData.group，task
  私有流仍由执行上下文决定。间接通用 helper 导入拒绝，不做运行时猜测或混合 bundle。
- 红测先复现旧 scanner 不认识后缀、直接 main 包装/普通 worker 路由错误；对应扫描、watch 与真实 esbuild 输入图已修复。TS
  直接用实际生成的 main 类型约束编译坏的 task，断言 TS2344；main 注册运行时额外用 isTask 拒绝类型擦除。
- 局部80项/226断言与正式/tests/fixture TS 均通过。
- **完整串行复验已完成，10 条命令全部退出 0**：81项测试/227断言/0失败；正式源码、tests、实际生成物与隔离 Electron fixture 的
  TypeScript 通过。原始日志：`.pi/tasks/01a0d829-b02b-76fa-bcb4-cd11fcc34903-56759/b24701f09.output`。
    - 开发与 ASAR 两种形态均：启动中关闭 ACK（STARTUP_SHUTDOWN_PASS）、首批 `[0,1,2]`、5MiB 结果 succeeded、3个默认模块3个独立
      utility、Hook `received=3/result=30/lateSubscriptionRejected=true/wrongIdentity=0`、页面提交期间卸载
      `subscriptions=0/result=100`、双 renderer `detached=4/remaining=69`、worker 崩溃 `WORKER_EXIT`、utility 崩溃
      `DISCONNECTED`、刷新 `replay=0/taskResult=30`。
    - 压力：接纳60/队满80，stream 33条、间隔20–22ms；probe 快照 workers=10/active=10、queued 49→39→29→19，另两模块独立
      PID。main 最大延迟开发11.49ms、ASAR13.47ms（仅观测样本，非上界）。
    - 排队超时 30,003ms（两种形态）；共同退出 10,012ms / 10,005ms。正式未签名 .app 与 dev 冒烟退出0：`PACKAGED_TASK`
      succeeded/value=1、`DESKTOP_RELOAD_BLOCKED true`。真实闲置回收墙钟 63,013ms：A 由10回收到1且 I/O 仍占位，B 保持1。
    - 本轮未出现 main 事件循环阻塞告警、未见之前的 sandbox 系统提示（不据此宣称修复）；仍有大 chunk 与签名证书提示。TS、
      `git diff --check` 均干净。
- 局部定向红测：旧 scanner 不认后缀、同名跨模式文件、遗留 `.ipc.ts`、main 内 `task` 未被生成类型拒绝；对应修复后扫描/watch/输入图/TS2344
  断言均通过。
- 旧的两个底层 emit 文件是发送器实现，不是业务入口；独立压力夹具内部仍可直接使用。

---

以下是上一轮单文件生成记录；全部数值仅代表上一轮源代码。

## 归档轮：单文件生成与直观 Promise

- 生成器只写 `service.generated.ts` 并清理旧三份产物。默认是类型与路由；esbuild 原生 query suffix 提供 `?main` / `?worker`
  构建视图，不额外写文件，不让业务实现进入错误入口。
- TS/编辑器仍使用真实生成物；夹具与 query paths 同步。生成的类型保留“模块只能含方法”的校验；Vite 继续监听合并后的路由文件。
- 页面控制引用直接使用公开 `RemoteJob`，局部 job 的结果和事件类型仍自动推导；`return job.result.then(...).catch(...)`，无
  void 包装按钮，保留卸载只退订、提交晚到保存 ID 的行为。
- 红测先复现：仍生成3文件而非1文件；main 业务误入 worker 时构建未拒绝。修复后定向19项/50断言通过。另补三种构建视图的真实输入图断言，以及真实
  MessageChannel 的 item1/item2 分发和退订隔离检查。
- 主动 LSP 检查11文件：5个确认干净，6个 inconclusive，未报告错误；不能冒充11个全部确认，以完整 CLI tsc 为类型证据。

**完整串行复验已完成，下方全部10条命令退出0。** 原始日志：
`.pi/tasks/01a0d829-b02b-76fa-bcb4-cd11fcc34903-56759/b5272f54b.output`。

- **79项测试、223次断言、0失败**；正式源码、tests、真实生成物与隔离 Electron fixture 的 TypeScript 检查通过。
- 开发 Electron / ASAR 均通过：启动中关闭 ACK、首批 `[0,1,2]`、5MiB 结果、3模块3个 utility、任务/广播隔离、故障恢复与刷新无重放。Hook
  均 received=3/result=30、lateSubscriptionRejected=true、wrongIdentity=0；真实页面提交期间卸载均新增订阅0、任务结果100。
- 双 renderer 均 detached=4、remaining=69，最终任务70。压力均接纳60/拒绝80，stream 33条、间隔20–22ms；probe 为10 worker/10
  active、queued 49→39→29→19，另两模块独立 PID 与池。main 最大延迟开发12.61ms、ASAR12.48ms，仅为观测样本。
- 排队超时开发30,004ms / ASAR30,003ms；共同退出10,009ms / 10,016ms。真实闲置回收墙钟63,008ms：A从10回收到1且I/O仍占位，B保持1，I/O随后完成。
- 正式未签名 .app 与 dev 冒烟通过，任务 succeeded/value=1、刷新拦截、隐藏窗口及资源检查保持。正式应用本次仍有134ms
  main事件循环阻塞提示，不承诺零干扰。
- 仍有大chunk、缺签名证书、开发夹具CSP/React DevTools提示；本次未见之前的sandbox系统提示，不据此宣称修复。Windows、原生GUI退出与签名安装等下方缺口保持。

复验后只同步文档与操作说明，没有再修改源码。

---

以下为上一轮已归档记录；其中“本轮”指该归档轮次，74项结果不替代上面的单文件改动复验。

## 上轮：参考成熟实现，不替换架构

参考材料和取舍见 REVIEW 的“开源实现参考”部分。没有安装线程池依赖、改变公开 API 或照搬强杀式取消。

新增回归先失败再修复：

- 池调用 terminate 后立即报告完成；现在正常关闭等实际退出 Promise，同时共用原来的关闭期限，不增加第二个等待窗口。
- 关闭后的 initialize 再创建 worker、关闭中的 initializer 悬挂，以及迟到 ready 把 initializer 错误转成成功；现在立即拒绝
  SHUTDOWN，禁止复活。
- 真实 Electron 复现启动中关闭时打印 `[thread:init] Error: SHUTDOWN` 并直接退出。修复后由关闭流程完成收尾；开发与 ASAR 均出现
  STARTUP_SHUTDOWN_PASS。
- 大参数已投递仍被 Scheduler 保存到长任务结束；现在投递后释放该引用。512KiB 实际 worker
  用例验证排队参数和调用者数组不被修改、两次结果均正确。不据此宣称整个调用链 RSS 已测量下降。
- 新监听器收到旧数据：组合 TaskStream 与真实 MessageChannel 的三个红测分别收到 `old`、`reserved`、`1/2`
  。增加每监听器入队序号边界后，只接收新事件；序号在等待容量前分配，原监听器继续接收全部事件，不新增历史缓存。

启动关闭红测日志：`.pi/tasks/01a0d829-b02b-76fa-bcb4-cd11fcc34903-56759/bbc3db258.output`。

## 前轮失败回归（本轮全部重跑）

- 旧连接句柄的 off/subscribe/abort 影响重连后恢复出的句柄；现在按 LocalJob 身份隔离，失效原因保留，清理旧
  listeners。订阅失败也不再静默吞掉。
- 流等待容量时，退订/同 ID 重订会接收到旧事件；现在记录订阅身份，不仅是连接 key。
- payload 在等待期间可被修改，导致计量与传输不同；改为原生 v8 一次快照、预留额度后交付同一份数据。
- shutdown 时尚在启动的 Promise 没有及时失败；现在立即拒绝 SHUTDOWN 并清除启动计时器。
- cleanup 在 signal 已取消后抛出的真实错误被伪装 ABORT_ERR；真实 worker 测试现保留 HANDLER_ERROR / CLEANUP_FAILED。
- “stopped ACK”被当作 OS exit，退出提前 resolve；现在原生 events.once 等实际 exit，所有模块共享一个 AbortSignal 的10秒期限。
- utility/worker 替补若先 ready 再崩溃仍可无限自旋；新的失败测试分别复现第三次启动，修复后等待实际使用才重新允许一次自动恢复。
- 缓存只计算 value/error，遗漏记录元数据；新测试验证总预算。缓存命中原来遍历排序全部终态、读取时钟101次；现在完成顺序 Map +
  累计字节 + 单调时钟，命中不全表扫描/重复重设计时器。
- Hook 卸载后的晚到回调仍可新增订阅，切换 jobId 的首个 render 暴露旧任务。真实 Electron 红测为
  `lateSubscriptionRejected:false, wrongIdentity:1`；修复后为 `true, 0`，任务仍完成。
- 普通 worker 方法向另一个模块广播时，调用成功但事件被静默丢弃；新增真实 worker 测试后修为 EVENT_WRONG_MODULE。

上一轮的失败回归也全部重新执行：业务值与 task-accepted 协议分离、任务状态更新、重复回调独立退订、断线后重新订阅、异步加载期间取消、相对
main import、utility bundle 隔离、1200ms 延迟后立即订阅、传输前 credit、主动 TTL、取消/worker 故障区分、冻结函数 task
包装、页面提交期间卸载。

## 抽象与原生能力

- Scheduler 现在仅服务所属模块；删除多模块 Map、跨池轮询、重复 active 计数、重复 submit/enqueue 验证及 RAW
  常量。模块隔离测试改成两个独立实例，没有机械删参数后仍冒充隔离测试。
- ready/submit/启动/activate 使用原生 Promise.withResolvers；示例延时用 node:timers/promises；退出等待用 node:events.once
  和 AbortSignal.timeout。
- 缓存使用原生 Map 完成顺序，不引入自定义 LRU/调度层。流使用原生 v8 序列化，不重复实现 payload 深复制或序列化计量。
- 真实 utility 池诊断只在 `tests/thread/utility-entry.ts` 包装；正式 service、main/utility 入口不含测试探针。

## 最终源码执行证据

以下完整串行命令全部退出 0：

```sh
bun run test:thread
bunx tsc --noEmit -p tsconfig.json
bun run test:thread:electron
bun tests/thread/package-fixture.ts
.pi/thread-packaged/mac-arm64/wali-thread-fixture.app/Contents/MacOS/wali-thread-fixture
bun run build:electron -- --dir
bun tests/thread/smoke-app.ts release/mac-arm64/wali-client.app/Contents/MacOS/wali-client
bun tests/thread/smoke-app.ts --dev
bun tests/thread/idle-production.ts
git diff --check
```

本轮完整日志：`.pi/tasks/01a0d829-b02b-76fa-bcb4-cd11fcc34903-56759/bb95b7469.output`。

- **74 项测试、207 次断言、0 失败**；正式源码/tests/实际生成 registry/隔离 Electron fixture 的 TS 均通过。tests 保留
  `types: ["node", "bun"]`。
- scan/watch 覆盖新增、删除、模块模式切换、嵌套事件文件的新增与修改；main/preload/utility 三种 bundle 入口均拒绝默认业务实现。
- 开发 Electron 与 ASAR fixture 都观察到 **3 个默认模块对应 3 个 utility**（automation/probe/stream）；app/shell/legacy 原生
  main 模块无 utility。
- 两种运行形态均验证：延迟接收句柄后立即订阅仍收到 `[0,1,2]`；私有流不进入广播；5MiB 结果送达、后续恢复 succeeded +
  JOB_RESULT_NOT_CACHED，本地原结果仍在。
- Hook 在开发收到3条、ASAR收到2条后卸载，任务均完成30；晚订阅明确拒绝，切换 id 的错误身份计数0。真实页面在提交期间卸载后新增订阅0，结果100。
- 双 renderer：第二个收到4条后关闭，另一个持续接收（本次69条），并断言最终业务结果70；离线历史不重放。
- renderer 重建后恢复结果30、replay=0。worker 崩溃报 WORKER_EXIT；utility 崩溃旧调用报 DISCONNECTED，下一次使用成功，不重跑旧调用。
- 队列超时开发30,004ms、ASAR 30,007ms；共同退出开发10,016ms、ASAR 10,009ms。

### 本轮真实进程压力观测

两种运行形态均提交140个约35ms同步调用：接纳60、队满80，另一模块收到33条流。

| 形态 | 流间隔  | main最大延迟 | probe utility四次快照                     | 其他模块                                               |
|------|---------|--------------|-------------------------------------------|--------------------------------------------------------|
| 开发 | 20–22ms | 12.12ms      | workers=10、active=10；queued=49→39→29→19 | stream独立PID、workers=1；automation独立PID、workers=2 |
| ASAR | 20–22ms | 11.64ms      | workers=10、active=10；queued=49→39→29→19 | 同上，所有模块分别采样                                 |

现在压力期间的数据来自 **每个真实 utility 内的 Scheduler**，不再只用独立池单测替代。stream 为普通广播示例，返回后槽位空闲，不能拿它证明
I/O Promise 占位；后者由下一节独立验证。采样是观测值，不是延迟上界或物理隔离保证。

### 生产60秒回收与正式应用

- 真实墙钟63,011ms：扩容后 A `{workers:10,active:1,queued:0}`、B `{workers:1,active:0,queued:0}`；61秒后 A 回到1且
  active仍1，B不变；63秒 I/O Promise 最终完成。
- 正式未签名 `.app`：main app:ping 成功、automation task succeeded/value=1、刷新拦截通过、Page.close 后应用仍在；托盘资源及
  unpacked utility/worker 文件存在。
- dev 首次构建、生成、Vite启动和 main 注册通过。正式应用冒烟本次仍观察到121ms的 main 阻塞提示，不能用夹具低延迟样本声称零干扰。
- 构建有大 chunk / 缺签名证书提示；开发夹具有 CSP/React DevTools 提示。前轮 ASAR 出现过
  `sandbox_extension_issue_file failed ... (Operation not permitted)`；本轮日志未出现，但原因未定位，不能据一次未出现宣称修复或完成签名安装验收。
- 本轮8个修改文件的主动 LSP error 检查：2个确认干净、6个 inconclusive，不能当作全部干净；类型证据以本轮完整 CLI tsc 为准。前轮记录过
  AST 风格 warning/hint，未为了清这些建议增加分层，也不宣称静态检查零告警。

## 未验收 / 不作承诺

1. **Windows 未实测**窗口、托盘恢复/退出、快捷键、安装包及残留进程。
2. macOS 原生托盘菜单、Cmd+Q、OS键盘尚未人工验证；CDP/host.shutdown/SIGTERM 不代替 GUI 显式退出及残留进程检查。
3. 真实 OS fork 初次失败未注入；启动/恢复失败及 ready→crash 重启预算只有 ModuleProcess/模拟 worker 单测。失败模块下
   renderer 首帧延迟未测。
4. 只运行未签名 `.app` 目录及 ASAR；签名、公证、DMG/NSIS 安装未验收；上面的 sandbox 系统提示待进一步定位。
5. TTL逻辑用短TTL/小容量测试，未单独跑满5分钟墙钟。跨任意 type-only 依赖的 watch 变更未单独覆盖；未作 ZCode 源码逐行对照。
6. 无任务持久化、历史流重放、自动回滚、故障续跑、任意void Promise追踪或物理资源零竞争承诺。预算针对序列化记录/事件，不是整个JS堆/RSS；10秒期限允许事件循环调度误差。

本轮没有 reset/checkout/提交或回退无关工作区改动。结束复验后仅同步文档与可复用操作说明，未再修改源码。
