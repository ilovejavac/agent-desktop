# 任务私有流迁移：最终审核（2026-09-27）

当前语义以本节、thread README/TUTORIAL 和 VERIFICATION 的本轮记录为准。下方旧审核完整保留为历史，旧的 activation
gate、50条/256KiB 总额度、ACK 释放生产额度、断连无重放及旧句柄失效规则已被替换。

| 需求                 | 当前实现与验证                                                                                                                                                                                                                                                                                |
|----------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 1 参考与基线         | STREAM-MIGRATION 记录 PI-Desktop/dsh 源文件、提交版本、81项旧基线及失败测试。采用有界日志、独立慢订阅者、snapshot-first、业务 accumulator、缓存快照和按 key/帧通知；不采用 uplink 256KiB 作为下行预算                                                                                         |
| 2 先失败再修复       | task-runtime 的离线/无ACK/额度红测；client/recovery-errors 的原句柄恢复、监听异常、恢复期间新增监听边界；原生夹具旧订阅/终态假设已改为新契约。具体日志见迁移记录                                                                                                                              |
| 3 类型与身份         | contract/context/ipc/use-job：TaskCursor 绑定 jobId/generation/sequence；task.withSnapshot 与独立 snapshots 回调贯通结果/事件/快照类型；connection/recoveryError 不伪造任务 state。contract-types 及生成契约类型检查                                                                          |
| 4 有界接收           | TaskStream 每 job 最近64条、单条完整编码256KiB，无总字节上限；emit-ack 在后台接收后返回；无订阅及无ACK150条、跨job独立、64条重放、超限与累计超256KiB测试。每订阅最多64条未确认，第65条隔离并发 CLIENT_TOO_SLOW                                                                                |
| 5 编码与内存         | events 一次 v8 编码、转移专属 ArrayBuffer；Utility 保有编码，每次投递独立解码。encoding 单测及 Electron 双Renderer 256KiB重放证明原始/首接收者修改不破坏留存；256KiB+1明确拒绝。16MiB只是窗口编码量，非RSS上界；不承诺无限并发payload                                                         |
| 6 一致快照           | context capture 固定值与水位，控制消息到拥有任务的 Worker，不占业务队列；Utility 先prepare再读快照、验证实际cut、按序接续。snapshot-controls 验证满池和并发emit；Electron Renderer重建超过64条走快照，无provider及读取期间再次淘汰明确失败                                                    |
| 7 自动恢复           | DirectClient 保留原 result/监听/已应用cursor，重连仅watch/resume，有限连接/控制超时，旧port/token/operation隔离；既有监听重放、新监听独立live fence。同步成功后才ACK，抛错/返回Promise均显式失败；原生断口重连、慢订阅恢复、SIGKILL代次丢失；不重发call/abort                                 |
| 8 生命周期与真实终态 | utility finish 关闭窗口，Worker finally close provider；task-table沿用5分钟/100条/4MiB，仅缓存正常终态记录。现有大结果/TTL/条数/总字节/取消/失败及离线终态测试保留，真实5MiB在线成功而后续不可缓存明确报错；无最终业务快照缓存                                                                |
| 9 双任务业务示例     | automation先累计再emit，运行中提供一致快照；session按jobId持有独立数据与订阅、A/B切换和停止。卸载只退UI观察，后台丢失展示错误并允许手动开始；Electron A取消/B完成500、不同内容及视图切换。simulate终态只返回{text,total,elapsedMs}，确定性示例可据此补齐；真实模型缺失内容应由业务service读取 |
| 10 React通知         | AutomationData块大小64，任务状态/控制/计数/块索引/块内容独立 useSyncExternalStore；按帧合批、终态flush，旧快照不可变，无观察者或RAF未运行也可读最新值。automation-store两项测试及原生Profiler证明A流更新不重渲染B控制区                                                                       |
| 11 文档与实测        | 四份要求文档均更新；最终命令及原生数值见VERIFICATION。历史记录不当作当前源码证据，不把本机macOS覆盖宣称为Windows或签名安装验收                                                                                                                                                                |

验收约束复核：保留 Renderer ↔ Utility ↔
Worker，Main仅既有原生服务/进程/Port交接；普通广播、.main.ts、跨模块校验、取消、线程池及窗口策略由原单测与Electron兼容夹具继续验证。未新增HTTP/WS、Typert/Cordis、共享内存、临时结果引用或框架磁盘缓存。生产刷新拦截代码保持，重建只由夹具控制。用户原有
chat-input、app-layout 改动保留；原未跟踪 TUTORIAL 仅更新相关语义。

恢复只重建当前业务状态，不保证逐条重演已淘汰的通知。进程丢失明确失败，框架不继续执行或自动重跑副作用。慢消费者自动尝试恢复一次，再次落后显式失败，可由业务调用recover重建；持久化、上游过载与手动继续属于service。

---

## 以下为迁移前审核归档（非当前流协议）

# 逐项审核：模块进程与任务框架

本表按需求逐项映射实现和证据。 **代码路径存在 ≠ 对应平台已验收；单测通过 ≠ 端到端全覆盖。** 最新命令结果见
`VERIFICATION.md`。最新文件后缀与统一 emit 的验证记录见 VERIFICATION：81项/227断言、TypeScript、开发 Electron、ASAR、正式
.app/dev 冒烟及真实60秒回收通过；先前 79项/223次断言只作历史记录。

## 提交前独立复核：实证发现，不按数量凑问题

本轮直接检查了扫描/构建隔离、host/utility/pool、任务表、流额度与 ACK、renderer 句柄/Hook、窗口退出，以及真实 Electron
夹具。沿用后续确认的 `.main.ts/.worker.ts`、单生成文件和统一 `emit`，不回退到早期 `main({...})` 方案。

新回归在真实 Electron 中先失败（日志 `.pi/tasks/01a0d2fb-ef46-7107-905b-4d9b3dcac58c-28120/bb84181ff.output`）：

1. **Hook 状态不驱动画面更新**：实际经历 queued → running → cancelling → cancelled，React 只渲染 `[queued, cancelled]`。根因是
   DirectClient 更新 getter 背后的状态，但 Hook 只在恢复完成及 result 结束时 setState。新增本地状态观察与卸载清理，不增加传输订阅或轮询。
2. **main 同回调订阅互相干扰**：两个订阅首条只调用一次，退订其中一个后另一个也失效（计数
   before=1/after=1，期望2/3）。原生事件分发改用每次注册独立的包装回调，并限制旧 off 只操作原来的 entry；不改变共享底层监听器的策略。

两个回归均加入 `tests/thread/renderer.ts` 和 Electron/ASAR 验收，未在正式 service
中放探针。核心机制有实际实现及对应测试，并非只做了接口壳；未因风格偏好、理论上可构造的恶意业务代码或缺少平台环境而强报
bug。Windows、原生 GUI 操作及签名安装等仍按下表和 VERIFICATION 的未验收项保留，不能宣称零隐藏缺陷。

## Tasks 对照

| 项                   | 要求核对与实现位置                                                                                                                                                                                                                                                                                                                                     | 证据 / 缺口                                                                                                                                                                                                                                                                  |
|----------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| T01 契约与失败测试   | 普通对象/.main.ts/.worker.ts、RPC/task、事件、取消、缓存、恢复、窗口；tests 保留 Node/Bun，fixture-types 相对导入真实生成物                                                                                                                                                                                                                            | contract/contract-types/generated-types、client/pool/task-runtime/process-lifecycle/host、scan/watch/bundle；Electron fixture 独立生成并 tsc。窗口 OS 行为不能只凭纯函数单测                                                                                                 |
| T02 main/task 契约   | `contract.ts`：task 保留完整工作返回值、注入 signal 的参数从 RemoteMethod 擦除；生成的 .main.ts 类型约束及 register.ts 运行时拒绝 task；不污染原函数                                                                                                                                                                                                   | task 类型断言、生成类型约束、main 注册运行时拒绝、共享/冻结函数测试。类型推导不是跨进程运行时泛型证明                                                                                                                                                                        |
| T03 扫描与生成       | `ipc-scan/plugin.ts`：后缀决定 .main.ts/.worker.ts 执行边界、同名 Events 继承；只生成 service.generated.ts，默认纯类型/路由，?main/?worker 构建视图隔离实现                                                                                                                                                                                            | 首次生成、模式变化、嵌套事件内容变化、新增删除、Events alias/interface、旧 .ipc.ts 拒绝及同名跨模式冲突；单文件与旧产物清理、共享/main/worker 三视图输入图、main/preload/utility 拒绝 worker 业务、worker 拒绝 main 业务。跨文件任意 type-only 依赖变更的 watch 尚未专门覆盖 |
| T04 每模块 utility   | `host.ts/process-lifecycle.ts`：窗口创建后并发启动，不等全体 ready；每 utility 初始化一个 worker；启动合并；失败待使用；自动恢复只一次，不自动重放工作                                                                                                                                                                                                 | Electron 的独立 PID、worker/utility 崩溃；新补 ready→crash 的重启循环测试。OS fork 初次失败仅控制平面模拟，未真实注入                                                                                                                                                        |
| T05 独立 Port        | host 仅 fork、连接、断连、退出；preload `postMessage` transfer；direct-client 分开 call/result/task-accepted/task-state/task-event/task-end、订阅/ACK/控制                                                                                                                                                                                             | 原生 main invoke；普通返回值与协议外层分离；连接 nonce、进程代次、执行 ID、jobId、请求 ID 分开。无 main 回退；连接失败/替换测试                                                                                                                                              |
| T06 池与队列         | `pool.ts` 每实例只有一个 slots/queue，删除多模块 Map、跨池轮询、重复 active 计数；1→10、空闲轮询、队列50/30s、闲置60s回收                                                                                                                                                                                                                              | 独立池、满队列、排队超时、round-robin、I/O busy、崩溃补建、真实60秒；生产 utility 压力快照只在测试入口观测，无正式服务探针                                                                                                                                                   |
| T07 模块任务表       | `utility.ts/task-table.ts`：Map、UUID+模块+进程代次、执行序列、状态、watchers、结果；队满拒绝、排队超时由 result 失败                                                                                                                                                                                                                                  | 普通 RPC 不变成句柄；queued/running/cancelling 同步；记录身份检查、不复用 ID；旧进程 ID、缓存过期、队满/超时证据                                                                                                                                                             |
| T08 上下文与取消     | `worker.ts/context.ts`：AsyncLocalStorage、每任务 AbortController；第一处 await 前建立归属；cancel 不进业务队列；取消后等待真实 Promise/清理                                                                                                                                                                                                           | 排队移除、满池满流可取消、真实 automation 多 worker、加载期间取消；新补清理失败不得伪装 ABORT_ERR。普通取消不 terminate                                                                                                                                                      |
| T09 事件作用域       | task 自动关联身份；普通 emit 广播；main 事件走原 IPC；renderer 创建本地句柄；activate 握手解决立即订阅抢跑                                                                                                                                                                                                                                             | 首批事件在 renderer 忙1200ms后仍收到；私有/广播隔离、并发任务、重复回调独立退订、两个 renderer。旧句柄 off 不影响重连后新句柄、订阅失败必须暴露；新增每监听器序号边界，排除传输中/预留/等待容量的旧数据                                                                      |
| T10 有界流与背压     | `events.ts/task-stream.ts`：原生 v8 一次序列化固定 payload；先申请 byte/count credit 后传送；直到所有原接收者 ACK/断开才释放；取消唤醒等待                                                                                                                                                                                                             | 50条/256KiB、超大单条拒绝、第三个100KiB payload不提前传入 utility；新补等待期 mutation 与退订/再订阅的历史串流。预算是序列化数据，不是整个 JS 堆/RSS 上限                                                                                                                    |
| T11 终态缓存         | 5min/100/4MiB，主动 TTL；原生 Map 完成顺序淘汰、累计字节，不在每次查询排序；单调时钟；预算包含记录元数据                                                                                                                                                                                                                                               | TTL/条数/字节、无访问也释放、取消错误、大错误、大结果未缓存、旧 ID；5MiB 真实传输保持 succeeded、本地结果保留；5分钟墙钟未单独跑满                                                                                                                                           |
| T12 renderer 与 Hook | `ipc.ts/direct-client.ts/use-job.ts`：普通业务结果、RemoteJob、一个 id 的恢复，泛型只作调用者声明；卸载退订不取消，无全局未处理 result 拒绝                                                                                                                                                                                                            | typed JobId / 显式方法泛型断言；真实 Hook、刷新恢复；本轮真实 Electron 红测复现 Hook 卸载后晚订阅及切换 id 的旧视图泄漏；修复后开发/ASAR 均为 lateSubscriptionRejected=true、wrongIdentity=0                                                                                 |
| T13 服务迁移         | app/shell 用 .main.ts 直接导出对象；automation 用 .worker.ts 的 task + await emit、原生 timers/promises；无 worker 本地 running/cancelled Set；订阅与累积放在应用级 automationSession（model/session.ts），页面只渲染 useSyncExternalStore 视图，开始/停止走 store.start/store.stop；控制引用直接 RemoteJob，局部 job 保留推导，返回 then().catch() 链 | 真实多 worker 取消、私有流、页面在提交期间卸载、页面卸载→重挂载续流（含离场期间产生的条目）；后台继续且保存 jobId。无 threadJobs/thread 包装；未批量改写无关业务                                                                                                             |
| T14 窗口与退出       | Windows/macOS close→hide；托盘打开/退出、Cmd+Q；停止接单/排队、协作取消、禁止重建；原生 once 等待实际 exit，共同 AbortSignal 10s                                                                                                                                                                                                                       | 关闭策略单测、主机退出 ACK≠exit 单测、共同期限、Electron 超时退出。本轮另验证池等待实际 terminate、禁止 initialize 复活、启动中关闭的真实 Electron/ASAR ACK；Windows/macOS 原生菜单和人工键盘未验收；Page.close/SIGTERM 不替代 GUI 显式退出                                  |
| T15 构建与资源       | 独立 utility/worker cjs 入口、asarUnpack、tray.png extraResources；dev 首次/watch 重建、生产每次生成                                                                                                                                                                                                                                                   | 开发启动、ASAR fixture、正式未签名 .app 冒烟；检查资源真实存在。未验证签名、公证、DMG/NSIS 安装流程；未做 ZCode 源码逐行对照                                                                                                                                                 |
| T16 文档与复验       | README、VERIFICATION、REVIEW 明确同一套架构与限制；测试夹具不进正式 service/main bundle                                                                                                                                                                                                                                                                | 正式源码、tests、实际生成物均通过本轮 tsc；结果已按本轮日志更新，平台缺口不勾选完成                                                                                                                                                                                          |

## Acceptance criteria 对照

| 项                                                          | 核对结果及证据定位                                                                                  |
|-------------------------------------------------------------|-----------------------------------------------------------------------------------------------------|
| A01 N模块=N utility，main无worker                           | T03/T04，Electron MODULE_UTILITIES + bundle guard                                                   |
| A02 renderer先显示、并发启动、失败不全局阻塞                | main.createWindow→host.start，无 await 全体；ModuleProcess 独立。失败模块下首帧时间未做 OS 注入测量 |
| A03 首启失败停重试，运行期一次恢复，无循环/热备/重跑        | T04/T06；本轮补齐“替补已 ready 又立刻崩溃”的循环漏洞；实际使用才重新允许一次自动恢复                |
| A04 普通结果/task句柄/main拒绝task                          | T02，普通结果形似协议也不误判                                                                       |
| A05 默认业务数据不经main                                    | T05；main只控制 Port/进程。测试采样是 fixture-only 控制消息，不是生产业务转发                       |
| A06 1→10、50项、30秒、闲置60秒、模块数不分摊                | T06，独立实例和实际墙钟；移除多模块调度层                                                           |
| A07 I/O/流背压仍busy，无CPU空闲推断                         | T06/T10，执行 Promise 结束才 settle；不采 CPU 判断槽位                                              |
| A08 私有任务流不混广播、不串任务                            | T09 + automation fixture、双任务/双 renderer                                                        |
| A09 立即订阅无抢跑，退订/刷新/断线无重放且不取消            | T09/T12；新补同连接重新订阅不能接到旧队列事件                                                       |
| A10 有界队列/内存、慢消费背压、取消/断连解除等待            | T10；额度包含预留和未ACK，payload固定快照；不承诺业务自行创建的任意数据受框架限制                   |
| A11 排队取消不执行、原上下文控制、清理后终态、旧执行不串    | T07/T08；执行 ID + jobId 校验；清理异常保留失败                                                     |
| A12 worker/utility故障明确失败、不重跑，其他模块可继续      | T04/T06，WORKER_EXIT / DISCONNECTED / JOB_PROCESS_LOST                                              |
| A13 useJob活动/缓存恢复、卸载不取消、终态控制拒绝、错误暴露 | T11/T12；Hook 自身晚订阅与切换 id 已在开发/ASAR 验证；旧连接句柄失效不能控制新连接                  |
| A14 缓存5min/100/4MiB                                       | T11；元数据计入预算；短时钟/小预算测逻辑，真实5MiB测传输，不假称已测5分钟墙钟                       |
| A15 隐藏后继续，显式退出共同10秒无残留                      | T14；本机 host/fixture验证，不等同 Windows/macOS 原生托盘退出验收                                   |
| A16 同步负载、另一模块流间隔、main延迟、各模块pool记录      | T06/T15；本轮增加真实 utility 的池快照采样，仅测试入口包装；无绝对零延迟承诺                        |
| A17 TS、生成/watch、进程worker、开发和包运行新证据          | T01/T03/T15/T16；本轮重跑证据已写入 VERIFICATION                                                    |
| A18 Windows/macOS分别实测                                   | **未全部验收**：Windows无本机环境；macOS原生菜单/键盘、签名安装缺口见T14/T15                        |
| A19 正式service无探针，main bundle隔离                      | T03/T13/T15；诊断包装仅 tests/thread/utility-entry.ts，正式入口不引用它                             |

## Necessary constraints 对照

- C01 不追踪任意 void Promise：只有 handler 返回/await 的 Promise 占执行位，`pool.test.ts` 明确测试。
- C02 普通取消不强杀：abort 只路由控制；terminate/kill 仅故障清理、闲置回收、应用退出期限。
- C03 不保证回滚、提交必执行、故障续跑、持久化、重放、无限并发：队列/结果/进程策略及文档均明确。
- C04 缓存仅 utility 内存：ID 带进程代次；退出/崩溃不恢复旧记录。
- C05 renderer 保存 jobId：无 Zustand/持久化接管；automation 示例使用 sessionStorage。
- C06 保留无关工作区修改：不 reset/checkout，不提交/回退其他功能；原有刷新拦截保持。

## 清单之外的重点审核

- 连接代次不仅用于 Port 接收，也必须约束旧 handle 的 off/subscribe/abort。
- 订阅代次与连接代次不同：同一连接退订再订阅也不能获得旧待发送数据。
- 页面级订阅会在切页时丢流：任务属于应用，私有流累积也必须属于应用（模块级 session store），页面只退订渲染。框架不重放事件，所以“切走再切回来”不能靠
  useJob 恢复补齐，必须由渲染层自己持有订阅与缓冲。
- 参数对象可变、带 getter、可能不可克隆；额度与实际传输必须对应同一份快照。
- “已取消 signal”不是“所有后续错误都是取消”，不能吞清理失败。
- “ready”不是无限重启许可证；未再次使用的替补不能 ready/exit 自旋。
- “stopped ACK”不是 OS 进程 exit；提前 resolve 会产生退出验收假阳性。
- 缓存记录的 ID/状态等也占预算；命中不应不断重新排序、重设定时器；TTL 不用可回拨墙钟。
- React 页面修复不等于 Hook 修复：晚到回调与 prop/id 切换已在 Hook 层独立检验。
- 普通广播没有 task 的 ACK 错误路径；所属模块错误必须在 worker 发出前拒绝，不能成功返回后静默丢数据。
- 同模块 item1/item2 按完整频道名隔离，退订一个不影响另一个；同名广播仍汇集多个普通调用，不伪称按调用隔离。
- 单生成文件不能靠 tree-shaking 碰运气隔离业务：默认视图没有运行时业务导入；主/worker 实现由显式构建视图提供；Vite
  不得忽略含路由的生成文件。
- 公共 `electron/service.ts` 的 emit 由构建器按直接导入者的 .main.ts/.worker.ts 后缀选具体实现；两种发送器不同时进入同一业务入口。来自任意
  helper 的间接公共导入拒绝，避免错误路径悄悄落到 main 或 worker。main 拒绝 worker 事件组，worker 检查自身模块，task 在
  worker 的 AsyncLocalStorage 下为私有流。

## 开源实现参考与取舍（本轮已复验）

保留现有模块隔离、task/RemoteJob API 和协作取消，不安装或替换为第三方线程池。

参考材料：

- [Piscina src/index.ts](https://github.com/piscinajs/piscina/blob/current/src/index.ts)：检索所得 `_onError`、
  `_onWorkerAvailable`、`destroy/close` 源码片段。直接全文抓取受本机 fake-IP/SSRF 限制，未完整克隆或宣称逐行审完仓库。
- [workerpool 历史 issue #147](https://github.com/josdejong/workerpool/issues/147)：关闭后晚到 ready
  的竞态；该问题已被上游修复，不是对当前版本的缺陷判断。

采用与验证：

- 参考 Piscina 的销毁流程，区分“请求 terminate”与“实际退出”：池正常关闭等待原生 terminate
  Promise；任务排空和线程终止共用原来的期限，不追加一个10秒窗口。
- 对照关闭期 ready 竞态，补齐 initialize 的停止检查、待就绪 Promise 拒绝、迟到 ready 不复活；用可控退出 Promise，而非只测调用了
  terminate；真实 Electron/ASAR 也验证启动中关闭正常 ACK，不误报初始化失败。
- 投递成功后释放 Scheduler 持有的 args 引用；队列里的 args 和调用者原数组不变。不宣称这是整个调用链的 RSS 测量或绝对内存上界。
- 自身流协议另补每个监听器的序号边界：序号在申请容量入口分配，订阅 ACK 返回边界；排队、已预留、传输中的旧事件都不能交给新监听器。原监听器仍正常接收，不增加历史事件缓存。

明确不照搬：

- Piscina 运行中 AbortSignal 终止 worker 的取消语义；本项目普通取消仍须协作完成清理。
- SharedArrayBuffer/Atomics 调度、通用负载均衡接口、动态任务队列插件层。本池最多10个 worker、50个排队项，没有证据支持为此再造复杂数据结构。
- 仅为了依赖名气把原代码搬进另一个适配层；只采用符合本项目约束、并能被回归证明的机制。

## 不扩张承诺

本轮不是 renderer XSS、任意不可信 Node 插件沙箱或全应用安全审计；可信业务代码仍可直接使用 Node 能力。worker 线程/utility
分开调度不等于数据库锁、CPU、内存、磁盘的物理隔离。测试版本提示、性能观测波动、缺少平台实测必须如实保留。
