# thread 通道验收记录

环境：macOS arm64，Electron 44.4.3，Electron 内 Node 24.21.0，Bun 1.3.14。当前设备 `availableParallelism=14`，全局 handler 预算 13；双 thread 分组夹具各有最大 6 个 worker。

## 已执行的检查

- `bun run test:thread`：tests TypeScript 检查 + **13 项测试 / 40 次断言**通过。
- `bunx tsc --noEmit`：正式源码通过。tests 有独立 tsconfig，加载 `node` / `bun` 类型；不是仅检查正式源码后推断 tests 正确。
- 生成类型夹具检查：正确参数/返回值/事件 payload 通过；错误类型、从 main 发 thread 事件、从 worker 发普通事件均由 `@ts-expect-error` 验证。
- watch 夹具：首次构建、新增命令、普通分组改 thread、新增嵌套事件目录、删除命令都会自动更新三个 gen.ts；不向正式 service 写探针。
- 真实 Electron 夹具：同步负载、Promise 执行位、void 后台事件、订阅清理、队满/超时、worker/utility 崩溃、刷新、退出收尾通过。
- ASAR 应用夹具：从安装包布局的 utilityProcess 启动独立 worker_threads，并通过同一生命周期检查。
- `bun run build:electron`：正式 renderer、Electron、DMG、ZIP 构建通过。
- 当前源码 `dev:electron` 启动通过。挂载正式 DMG 后启动通过，main 的 app ping 返回 `pong`；关闭最后窗口后 macOS 进程退出码 0，挂载卷已卸载。
- esbuild metafile：main 的 service 输入只有 `app.ipc.ts` / `shell.ipc.ts`；用户已 opt-in 的 `automation.ipc.ts` 只进入 thread-worker，utility 无 service 输入。隔离业务 sentinel 在 main/utility bundle 中不存在，且业务顶层检查只允许 worker 执行。
- `git diff --check` 通过。

## 压力与时序实测

A 提交 140 个各占用约 35ms 的同步调用；B 自己的 worker 以目标 20ms 间隔推送 30 条事件，再推 3 条验证部分退订。A 每模块 6 个执行位 + 100 个排队位，因此 106 个调用接收、34 个明确 `QUEUE_FULL`。

| 观测 | 开发 Electron 夹具（最终回归） | ASAR 夹具 |
|---|---:|---:|
| B 流间隔平均 | 20.97ms | 21.21ms |
| B 流间隔最大 | 21ms | 24ms |
| main 事件循环延迟 p99 | 11.11ms | 15.78ms |
| main 事件循环延迟最大 | 11.15ms | 15.82ms |
| 30 秒排队超时 | 30,003ms | 30,002ms |
| 卡住 worker 的退出收尾 | 10,010ms | 10,010ms |

main 使用 `monitorEventLoopDelay({resolution: 10})`，上述是该采样分辨率下的实际 histogram 数值，不是扣除 10ms 基线后的额外阻塞量。退出配置截止为 10,000ms，实测包括定时器/进程调度开销；这不是硬实时保证。CPU 竞争和 utility 分发开销不可能被表述为绝对零延迟。

worker 崩溃返回 `WORKER_EXIT`，后续调用恢复；utility 被 SIGKILL 后旧请求返回 `DISCONNECTED`，新连接可调用，不重试旧调用。刷新前后后台完成计数 2→3；断线事件重放数为 0。

## 验证边界与注意事项

- 仅验证 macOS arm64；Windows/Linux 包未验证。DMG/ZIP 未签名，未验证 Gatekeeper/公证分发。
- 日志有现有 Vite 大 chunk 提示及夹具的 CSP/Electron sandbox 资源警告；它们未阻止上述测试，不宣称日志完全无警告。
- 原始 main `Events` / emitter 行为由隔离 legacy 夹具验证；用户在实现期间主动将 automation 改成 thread。本次保留此改动，仅配套修正其 emitter import。
- **automation 的 running/cancelled 仍是 worker 局部集合**。多个 worker 间不共享，不能承诺迁移后的跨 worker 取消行为与旧 main 单例一致；业务状态共享未纳入本次框架改写。
- detached Promise 必须由业务 catch；它不占框架执行位，也不延长退出等待。框架不提供 detached 工作的 CPU 硬配额、事件持久化或“提交必执行”。

使用与结构见 `electron/thread/README.md`；完整原始执行输出位于本地 `.pi/tasks/` 的对应 thread regression / packaged thread lifecycle / final desktop acceptance 记录。
