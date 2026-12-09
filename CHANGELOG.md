# Changelog

## 2026-12-09 — 全量同步 beUI 组件

### 这次做了什么

- 将 beUI 公开 registry 从 160 个 item 同步到 238 个 item，新增 78 个。
- 新增内容覆盖音效系统（`sound-kit` 及各交互音效）、QR 码、彩带、语音条、消息状态、通知铃、表情选择、投票、文本变形、波纹揭示、评分、锁/静音切换、滑动卡组、航班选座、书架等组件。
- 补齐新组件依赖：`uqr@^0.1.3`。
- 将新组件依赖的共享能力合并进现有本地版本：`SPRING_MORPH`、焦点辅助函数、音频输出/全局音量/静音设置。
- 旧版 `date-range-picker` 快照与最新上游文件不兼容，已按最新 registry 重新生成。

### 改了哪里

- `scripts/beui/manifest.json`：记录全部 238 个 item 及文件哈希。
- `scripts/beui/README.md`、`scripts/beui/install.ts`：更新全量 item 数量和新增依赖说明。
- `package.json`、`bun.lock`：新增 `uqr`。
- `src/lib/ease.ts`：新增 `SPRING_MORPH`。
- `src/lib/focusable.ts`：新增 `focusablesIn`、`focusFirstIn`、`cycleTab`。
- `src/lib/audio-context.ts`：新增全局音量/静音注册、`audioOutput` 与 `playerGain`。
- `src/shared/ui/motion/**`、`src/shared/ui/agents/**`、`src/lib/sounds/**`：新增本次同步的组件与音效源码。
- `src/shared/ui/motion/date-range-picker/`：重新生成为最新版本，支持单选模式等新能力。

### 前置条件

- 可访问 `https://beui.dev` 获取 registry 与 item 源码。
- 本机已安装 Bun，并能执行 `bun run beui:install`。
- 全量同步必须使用 `--all`，否则安装器会恢复精简清单并清理清单外文件。
- 新组件需要的 npm 依赖需单独安装，本次为 `uqr`。
- `scripts/beui/local-overrides.json` 中的本地定制文件不会被安装器覆盖。

### 完成后系统获得什么

- 本地拥有 beUI 公开 registry 的全部 238 个 item 源码，后续可直接 import 使用。
- 可使用统一的音效能力，包括全局静音、音量控制和多播放器增益管理。
- 可使用 QR 码、彩带、语音条、消息状态、社交操作按钮等新交互组件。
- `date-range-picker` 与最新上游保持一致，支持范围选择和单选等模式。
- TypeScript 类型检查与 Vite 生产构建均可通过。

### 验证

```bash
bunx tsc --noEmit
bunx vite build
bun run beui:check -- --all
```

结果：类型检查和构建通过；全量校验无文件缺失、无上游更新。

### 注意事项

- `beui:check` 仍会报告约 1670 个既有 vendored 文件的“本地已改动”。这是之前文件按本项目 Prettier 规则格式化后与上游生成内容产生的存量差异，不是本次新增组件缺失。
- 本次新增文件保持安装器生成格式；如需统一为 4 空格缩进，需要额外格式化，并接受 `beui:check` 对格式化文件的差异提示。

## 2026-12-09 — 修复命令模式中文输入

### 这次做了什么

- 修复在输入框输入 `/` 后使用中文输入法时，命令菜单被关闭且不再恢复的问题。
- 输入法组合结束后重新识别 `/` 触发词，并用中文查询过滤命令列表。

### 改了哪里

- `src/features/chat/ui/chat-draft-editor.tsx`：改用原生 `compositionstart` / `compositionend` 监听；组合结束时同步草稿并重新设置 slash trigger。
- `tests/chat-stream/new-chat-preload.ts`：新增中文 IME 输入后命令菜单恢复、中文查询过滤的回归用例。

### 前置条件

- 使用支持组合输入的中文输入法。
- 在聊天输入框中先输入 `/` 进入命令模式。

### 完成后系统获得什么

- `/` 后可以直接继续输入中文，命令菜单会保持可用并按中文查询过滤。
- 中文输入法确认候选词不会误发送消息，原有 Shift+Enter 换行行为保持不变。

### 验证

```bash
bun run build
bun run test:chat:electron
```

聊天命令与中文 IME 相关用例通过。该测试套件后续独立的流式文本渲染用例仍有既有失败（`Completion dumped queued text`），与本次命令模式修改无关。
