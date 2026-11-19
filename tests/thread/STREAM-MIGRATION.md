> 2026-09-27 参数调整：当前每任务窗口为 **64条**、单条完整编码上限 **256 KiB（262144字节）**；单订阅未ACK投递上限同步为64，窗口最大编码量16
> MiB。终态缓存仍为5分钟/100条/4 MiB。下方100条/512KiB及相关实测数值属于调整前记录。

# 任务私有流迁移记录

最终实现与验收见 REVIEW.md /
VERIFICATION.md。以下进度按时间归档，不代表尚有对应待办。最后补充：原生无快照、快照再次淘汰、512KiB及多1字节、双Renderer重放已通过；恢复期间新监听使用独立live
fence；simulate不返回最终历史数组。

## 2026-09-27 双任务页面与原生恢复专项进度

- automation 新增 `simulate` 类型化任务，`produce` 保持数字结果的调用兼容；两者复用业务 accumulator/provider，先累计再
  emit。该阶段simulate曾返回完整业务结果；最终审核已改成小型确定性描述{text,total,elapsedMs}，不在终态缓存历史数组。
- 应用级 session 按 jobId 存 A/B 数据及订阅，页面可并发、切换、单独停止和手动重新开始。`AutomationData` 保留
  useSyncExternalStore，按64条块提供不可变缓存；控制区、任务状态、计数、块索引和块内容分别观察。两项存储测试验证合批、引用稳定、旧值不变、无人观察或RAF未执行时读取新值。
- 扩展的 Electron 专项运行退出0（`/tmp/wali-automation-recovery-electron.log`）：DUAL_AUTOMATION
  A=cancelled/B=succeeded/BCount=500、unrelatedControlRenders=0；LIVE_RECONNECT
  before=26/after=300/snapshots=0；SLOW_CONSUMER withheld=100/recoveries=2/slowCount=600/fastCount=600；SNAPSHOT_REFRESH
  baseline=254/increments=1746/total=2000；Utility实际SIGKILL后普通RPC=DISCONNECTED、原活跃job=JOB_PROCESS_LOST。普通广播、Hook、页面重挂载、双Renderer、队列和退出继续通过。
- `bun run test:thread` 100 pass / 315 assertions（`/tmp/wali-automation-unit.log`），生产目录构建退出0（
  `/tmp/wali-stream-build.log`），构建报告未签名证书和大chunk提示。构建/原生专项后又统一了produce的快照实现、补上snapshot
  reader的执行上下文，因此最终源码仍需完整复验。
- README/TUTORIAL 已开始更新为新语义。剩余验收重点：原生无快照/恢复期间再次淘汰、编码边界和二次原生重放、完整当前源码四命令、REVIEW/VERIFICATION逐项映射，以及完成审计。
- 该轮末当前源码：`bun run test:thread` **101 pass / 318 assertions**（`/tmp/wali-automation-final-unit.log`）；生产 tsc 和
  diff --check 退出0。补充了拒绝异步事件/快照回调作为已应用状态的检查，避免 Promise
  拒绝后游标仍推进。此检查、produce快照统一和snapshot执行上下文修正之后的 Electron/生产构建留到最终复验；本轮进程均已退出，没有待观察句柄。

## 当前进度（2026-09-27，尚未完成验收）

- TaskStream 已换成每 job 100 条 / 单条完整 v8 编码 512 KiB 的留存窗口。无总字节额度，ACK 只修改订阅者 outstanding；第 101
  条未确认投递触发该订阅的 CLIENT_TOO_SLOW，生产者继续接收。
- Worker 单次编码后转移专属 Uint8Array 的 ArrayBuffer；Utility 留存该份编码并按接收者解码。删除 emit-reserve 协议和阻塞业务接收的
  activation gate。
- `TaskCursor` 绑定 jobId/generation/sequence；普通新增监听使用当前边界，task-resume 从已应用游标或零开始重放。Utility 的订阅
  token 防止旧 ACK/off 影响新订阅。
- `task.withSnapshot<S>()` 的业务闭包通过 provide/capture 提供快照；capture 固定编码值和当前事件水位，异步读取完成不能改写水位。Scheduler
  控制请求定位拥有该 job 的 Worker，绕过满池队列；结束释放 provider，未使用最终快照缓存。
- Utility 的恢复路径先 prepare 观察，再读取业务快照，用实际 cut 验证窗口和有序重放；读取期间再次淘汰明确报错，未新增恢复专用无界事件队列。
- DirectClient 保留暂时断连时的 result/监听/已应用游标；重连只 watch + task-resume。连接恢复状态与任务 state 分开；快照回调独立于
  events。业务监听抛错不 ACK、不推进 cursor；recover 显式重建快照，未重跑任务。Hook/JobId/RemoteMethod 已贯通快照类型。
- 已替换旧背压测试，并补上真实 worker_threads、满池快照控制、异步快照水位、变更后重复重放、游标去重、旧订阅帧隔离、监听失败及有限连接超时测试。
- 当前 `bun run test:thread` 退出 0： **93 pass / 286 assertions**；`bunx tsc --noEmit -p tsconfig.json` 退出 0。日志
  `/tmp/wali-stream-client.log`。这不证明 Electron 或全部用户需求完成。
- 随后的旧 Electron 兼容夹具已通过：`bun run test:thread:electron` 退出 0（日志 `/tmp/wali-stream-electron-core.log`）。实际
  Electron 44.4.3：忙碌 Renderer 后运行中窗口重放60条；短任务无需激活完成；5 MiB
  在线结果和恢复错误；Hook状态/卸载；页面退订/重挂载；双Renderer；普通广播压力/队列；Worker/Utility普通调用崩溃；刷新；30秒队列超时和共同10秒退出。
  **该夹具尚未补全新业务快照、活跃 job 的 Utility代次丢失及新双任务页面验收，不作为任务完成证据。**
- 本轮期间另观察到 `src/widgets/app-layout/app-layout.tsx` 的外部修改；本任务未编辑该文件，继续保留。
- 本轮末增补恢复错误用例后，`bun run test:thread` 再次退出 0： **98 pass / 303 assertions**（
  `/tmp/wali-stream-client-complete.log`）；生产和 tests 的 TypeScript 检查均退出 0，`git diff --check` 通过。没有尚在运行的本轮测试进程。
- 剩余：automation 双任务业务/UI 与按块合批、更多真实恢复错误和终态交接覆盖、Electron Renderer 重建/进程丢失/真实
  MessagePort 新协议验证、README/TUTORIAL/REVIEW/VERIFICATION 全面更新、生产构建与逐项验收。现有 Electron
  夹具仍含旧“延迟订阅必得所有已结束事件”及旧订阅数量断言，需要按新终态/窗口契约更新。

下面的基线、红测和“待做”表保留为迁移历史；当前实现与验证状态以上述进度为准。

## 2026-09-26 基线（尚未完成迁移）

- wali-client HEAD：`ea3f4ca5d936b625e2979eeca536dbe913922943`。
- 开始时已有改动：`src/features/chat/ui/chat-input.tsx`（+2/-5）；未跟踪的 `electron/thread/TUTORIAL.md`
  。保留这两份用户内容，教程后续仅修正本任务涉及的语义。
- `bun run test:thread` 退出 0：81 pass / 0 fail / 227 assertions。原始日志 `/tmp/wali-stream-baseline.log`
  （临时验证日志，不是框架磁盘缓存）。
- 当前旧实现：TaskStream 的 count/bytes 是未 ACK 额度，默认 50/256 KiB；离线 reserve 返回 undefined；DirectClient.disconnect
  拒绝全部 job.result 并清除监听；utility 激活 gate 阻塞事件接收。

## 已阅读的参考源码和采用范围

参考仓库均为本机 `/Users/lucheng/project/dev/` 下源码，不使用仅来自方案描述的推断。

| 源码（仓库相对路径）                                                                                 | 已核实机制                                                                                                   | 本次对应                                                                 |
|------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------------|
| PI-Desktop `packages/agent-host/src/event-log.ts`                                                    | EventStream.append/evict/replay；epoch + sequence；EventHub 每订阅 outstanding，CLIENT_TOO_SLOW 移除单一订阅 | 每 job 100 条窗口；游标验证；独立投递额度。数量和 512 KiB 来自本任务要求 |
| PI-Desktop `apps/desktop/src/stores/slices/events-slice.ts`、`apps/desktop/src/lib/frame-batcher.ts` | streamUpdates 合批；终态 flushNow；按 key 累积                                                               | 高频业务通知按帧发布，终态不等待 RAF                                     |
| deepseek-harness `packages/api/session-controller/src/history.ts`                                    | 先注册观察再读快照；实际 cursor；丢弃覆盖前缀；expectedSeq 连续性检查；finally 解除观察                      | Worker 一致快照与后续增量交接。不会照搬无界 buffered 队列                |
| deepseek-harness `packages/api/session-controller/src/assistant-stream.ts`                           | 业务 accumulator；逐 revision accept；dirty 缓存不可变 snapshot                                              | service 持有权威业务数据，框架不累计会话                                 |
| deepseek-harness `packages/api/session-controller/src/client/sessions/notifier.ts`                   | markFrameDirty/markDirty；ensureFresh 不消耗待发通知；无观察者延迟物化；scheduleGeneration                   | 按帧通知、稳定快照、无人观察时同步读取最新状态                           |
| deepseek-harness `packages/client/ui-chat/src/client/chat/use-turn-data.ts`                          | source(key) + useSyncExternalStore                                                                           | 任务/数据块订阅边界                                                      |

PI-Desktop HEAD：`79cd7ae8e152430cc4a5455983fff8c6a97b29e1`。
deepseek-harness HEAD：`477b4f420553e8a52c2fbccc464d7561b239c443`。

不引入两项目的 HTTP/WS、Typert/Cordis、持久化及进程架构。dsh uplink 256 KiB 不作为模型流或 UI 下行预算。ACK 与 React 绘制分离；50
MiB 只表示 100 × 512 KiB 编码事件的最大留存量，不是 RSS 上界。

## 迁移验证清单

| 要求                             | 原断言/缺口                              | 新证据要求                                                                      | 状态                               |
|----------------------------------|------------------------------------------|---------------------------------------------------------------------------------|------------------------------------|
| 离线独立窗口、100 条淘汰         | offline events have no replay            | A 120 条保留 100、B 不受影响、窗口内精确重放                                    | 前半红测已复现；重放待补           |
| emit 不受慢消费阻塞              | production count limit / blocked credits | 150 条无 ACK 全接收；慢订阅隔离；快订阅连续                                     | 无 ACK 红测已复现 50/150；其余待补 |
| 单条 512 KiB、无总字节预算       | 256 KiB 总额度                           | 完整编码恰好上限/多 1 byte；多条累计超上限                                      | 红测已复现                         |
| 类型贯通、独立快照/游标/连接状态 | 只有 JobId<R,E>                          | contract-types 与真实生成契约正反例                                             | 待做                               |
| 快照一致交接                     | 无此路径                                 | 快照读取并发 emit、去重/缺口、池满控制、再次落后、有/无 provider                | 待做                               |
| 自动重连                         | disconnect 立即拒绝                      | 原 job.result 保留、原监听恢复、无 call/abort 重放、超时出口                    | 待做                               |
| 真实终态/丢失                    | cache 单测已存在                         | 重连期间成功/失败/取消、过期、代次丢失、大结果在线/恢复                         | 原测试保留，新增待做               |
| 安全编码/转移                    | reserve 后再传数据                       | 入队后修改不影响、重复/多订阅重放未 detached；真实 Node/Electron                | 待做                               |
| automation A/B 与通知粒度        | 单任务复制数组                           | 并发隔离、切页、取消、按块 uSES、RAF 未执行仍可读/完成                          | 待做                               |
| 兼容性                           | baseline 81 项                           | 广播/main/跨模块/取消/池/窗口原测试继续通过                                     | 待复验                             |
| 文档和集成                       | 文档仍描述旧契约                         | README/TUTORIAL/REVIEW/VERIFICATION；四条指定命令；真实 Renderer 重建及进程丢失 | 待做                               |

## 首轮红测证据

`bun test tests/thread/task-runtime.test.ts -t 'replay contract'` 退出 1，4 fail：离线 count=0（期望100）；无 ACK
只完成50（期望150）；512 KiB 被 EVENT_TOO_LARGE 拒绝；离线多条累计 count=0（期望4）。未改运行时代码前已验证失败，不能将此状态称为实现完成。

`bun test tests/thread/client.test.ts -t 'replay contract'` 退出 1，1 fail：替换连接后原 job.result 返回 DISCONNECTED，期望自动
watch 原 job 并取得真实终态结果42。

`bunx tsc --noEmit -p tests/tsconfig.json` 退出 0：上述失败来自运行时契约，而非新增测试无法编译。运行时尚未改造，完整验收仍待完成。
