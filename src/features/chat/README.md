# 聊天事件与实时渲染

`ChatWindow` 只接收 `ChatState`。`ChatSession.receive(event)` 同步归并每一条协议事件，React 按帧观察最新状态；不等待整个消息、turn
或 agent 结束。顺序由消息与 `contentIndex` 决定，不预设思考、工具、正文的排列。

- `thinking/text/toolcall` 的 `start` 创建块，`delta` 更新当前块，`end` 用完整内容校准。
- 工具通过 `toolCallId` 关联，执行输出快照替换旧输出；`toolResult` 更新同一个工具块。
- `message_end` 校准消息，`turn_end` 保留已有消息并等待下一轮。
- `agent_settled` 结束 agent 循环，Runtime 的终态事件结束前端请求。中断或错误时保留已接收内容并关闭未完成块。
- 切页只退订界面观察。当前请求继续接收事件，停止按钮按请求 ID 取消生成。
- 每次 agent 的起止时间与完成状态保存在 `ChatState.runs`，重复的本地／来源 `agent_start` 和终态事件不会重置用时。
- 从请求发起、尚未收到第一条消息起，就显示动态执行状态，运行中不显示计时数字，也不启动运行时长的界面计时器。图标使用带拖尾的 beUI
  `Loader` comet。状态位于本次用户提问下方的正常消息流中，使用 `sticky top-0`
  ，仅当该行滚到可视区顶部时吸顶，向回滚时恢复原位。状态由实际事件切换为准备中、思考中、准备调用工具、搜索中、读取文件中、编辑文件中、运行命令中、准备回答、正在回答、正在收尾或正在重试；不预设顺序。跨
  turn 和 delta 不改变执行起点，重新进入页面恢复实际执行阶段。整次完成后移除吸顶状态，“用时”显示本次用户提问的起止时间差并随对话滚动，纯正文回答也显示该用时。时长支持秒、分秒、小时分秒，例如 `59秒`、`2分 3秒`、`1小时 2分 3秒`。
- 生成中按协议顺序实时展示；整次成功结束后，除最后一个 turn 的正文外，所有思考、工具和中间回答默认折叠为“用时 2m3s >
  ”。展开后显示原始顺序的执行记录，其中工具组、每次工具执行详情和思考仍各自默认收起，可逐层展开；最终回答只显示一次。失败／中断保持部分内容可见。左侧导航仍按整次问答定位。
- 完成后的“用时”按钮随执行记录正常滚动，不吸顶；执行中的动态状态仍在滚到顶部时吸顶。动态图标使用 beUI `Loader` 的 comet
  彗星拖尾效果。工具命令标题使用静态文字，避免滚动切换动画的模糊影响可读性。
- 执行状态文案使用 beUI `ReasoningText`，每次随机选取 cascade 逐字、swap 整句或 scramble 解码效果，支持中文。每个阶段提供至少六句长短不同的相关短语，约
  2.6 秒随机轮换，文案和动画均避免连续重复；事件改变时立即选取对应类型的文案，普通 delta
  不重置轮换计时。累计计时不重置。工具类型还覆盖测试、构建、安装依赖、检索记忆、查询数据、版本操作、生成图像、子任务及上传下载；未知工具显示原名称。命令标题仍保持静态清晰。
- 工具执行中和完成后，单个工具详情与多工具组都默认折叠，点击可查看实时参数与输出。运行中标题显示“正在运行 + 当前命令”，没有命令参数时显示工具名。
  连续的两次及以上工具调用合并为一组，组标题跟随当前执行的命令；全部完成后按首次出现顺序描述读取文件、搜索 Web、编辑文件、运行命令等操作，同类操作只显示一次，保留失败／取消提示，不展示调用总数和箭头，点击摘要可展开。
  只有一次调用时不创建工具组，直接展示折叠的工具项。思考或正文会分隔工具组，消息与 turn 边界本身不分隔；整次执行记录展开后沿用相同分组，组内工具详情仍默认折叠。
- 思考默认折叠，可手动展开查看流式内容；整次执行结束后立即开始收起执行记录，不再等待延迟。展开／收起保留约 280ms 的高度／透明度过渡，期间继续接收和渲染后续事件。实时内容与完成记录复用同一容器，避免完成时重建工具组、让旧结果闪现；重新打开完成记录时，内部思考与工具详情仍默认收起。历史记录首次加载保持折叠，减少动态效果设置下立即完成过渡。

## 历史结果与后续流

历史后端无需使用固定 DTO。`useChat(session).loadHistory(data, adapt)` 接收任意来源的数据，通过来源适配函数转换为内部
`ChatHistoryRun[]`：每项为一次用户提问，包含 `user`、按序 `turns[].messages`、`startedAt`、`endedAt`、`status`。消息复用
`ChatWireMessage` 完整快照，思考、正文、工具调用保持原始 content 顺序，工具结果用 `toolCallId` 关联。也可直接传内部格式给
`loadHistory(history)`，或用 `createHistoryState(history)` 生成只读展示状态。

```tsx
const chat = useChat(sessionId);

// 请求历史完成后只初始化空会话一次。adaptHistory 由实际接口字段决定。
getChatSession(sessionId).loadHistory(await fetchHistory(sessionId), adaptHistory);

// 实时事件追加到同一个会话，历史问答和 turn 不变。
await chat.run(createDesktopChatSource(prompt, sessionId));
return <ChatWindow state={chat.state} />;
```

已有本会话历史或正在运行时再次调用会抛错，避免异步历史响应覆盖新流。重新进入页面时复用 `getChatSession`
的会话，不要重复加载。如果存的是原始事件，可用 `ChatSession.receive` 或 `reduceChatEvent`
按原始接收时间同步重放；应在展示前重放完成。只有最终正文的历史无法还原已丢弃的思考、工具输出、turn
边界或准确用时，来源需保留这些信息或提供明确的映射。

历史完成记录与实时结束记录复用同一展示：每次用户提问一个左侧导航项，最后 turn
正文常显，思考、工具与中间回答放在可展开的执行记录中；加载历史不会先展开再自动收起。错误／取消记录保留部分内容。新流在下方创建新的问答和导航项。

## Electron ChatRuntime

`desktop.chatRuntime.send(sessionId, prompt)` 通过现有 IPC 把输入送到专用常驻 Worker。Runtime 按 `sessionId`
复用 `AgentSessionService`。同一会话的输入在 `agent-core` 内排队，不同会话可以并发等待模型。发送返回请求 ID，
表示输入已接纳。`events.chatRuntime.event` 携带 `sessionId` 和 `requestId`，分别推送流式内容和请求终态。

`AgentSessionService.close(30 * 60_000)` 在运行和队列清空后开始计时，期间的新输入重置计时。关闭完成后 Runtime
回收实例。后续请求按相同 `sessionId` 创建新实例。当前 core 使用内存历史，实例回收或进程退出后模型上下文需要接入持久化恢复。

```tsx
const chat = useChat(session);
await chat.run(createDesktopChatSource(prompt, session));
return <ChatWindow state={chat.state} />;
```

`ChatView` 默认使用上述来源，需要 Electron 环境。适配器先订阅事件，再发送请求，成功、失败和停止后释放订阅。

## Electron task

可用通用任务适配器对接其他业务的任务事件通道。

```tsx
await chat.run(createTaskChatSource(job, listener => job.events.event(listener)));
```

也可以用 `<ChatView createSource={factory} />` 注入上述来源。已有任务订阅可直接调用 `chat.receive(event)`
；此方式由调用方负责退订、任务终态与错误处理。

旧演示保留在 `ui/chat-preview.tsx`，实际聊天窗口不再使用演示数据。正文复用已有 `markdown-it` 解析为 React 节点，代码围栏使用现有
`CodeBlock`。未闭合围栏随流显示，闭合后独立完成；代码染色沿用 Electron highlight worker，未识别语言仍显示原始代码。Markdown
不启用原始 HTML。

数学公式使用 KaTeX，支持行内 `$...$`、`\(...\)` 和块级 `$$...$$`、`\[...\]`。公式按 Markdown token 解析，代码块、行内代码与转义美元符号保持原文；流式公式未闭合时显示文本，闭合后排版。语法错误保留可读内容，不影响后续正文。块级长公式可横向滚动，字体与样式随应用本地打包。

## Markdown 能力与依赖边界

| 能力 | 当前实现 | 依赖／后续工作 |
| --- | --- | --- |
| 标题、强调、引用、列表、删除线、表格、图片、自动识别网址 | 已支持 | 已有 markdown-it |
| 数学公式 | 已支持 | 已有 KaTeX 与 TeX 解析插件，字体本地打包 |
| 代码高亮 | Electron worker 按需加载 Shiki 自带语言，兼容官方别名及 golang、typescriptreact 等常用标签 | 已有 Shiki，无需安装语言编译器；普通浏览器预览保持纯文本 |
| 蓝色 Markdown 链接 | 已支持，网页链接由 Electron 交给系统浏览器 | 样式与现有 Electron shell，不需要新包 |
| 本地文件链接与行号定位 | 尚未接入；蓝色样式不代表文件能打开 | 需要文件来源／工作目录、路径解析、文件预览或编辑器打开动作；属于应用能力 |
| 图片相对路径与附件下载 | 远程图片可显示，本地附件尚无解析服务 | 需要附件资源映射与 Electron 下载／打开动作 |
| 任务复选框、脚注、标题锚点 | 尚未接入扩展 | 按产品需求接入 Markdown 插件和对应 React token 渲染 |
| Mermaid 图表 | 已支持流程图、时序图等 Mermaid 代码围栏 | 已有 Mermaid，按需加载、本地打包 |

高亮语言需在代码围栏中指定（例如 `go`、`ts`、`rust`）。空标签／未知语言与超过 40,000 字符的代码保留纯文本。语言语法随 Electron worker 打包，运行时无需联网下载，渲染进程不加载 Shiki。

Mermaid 围栏未闭合时显示流式源码，闭合后立即渲染 SVG；最终消息没有闭合围栏时也会尝试渲染。每幅图支持鼠标拖动、Ctrl/⌘ + 滚轮缩放、触控双指捏合、放大／缩小按钮、重置并适应窗口、双击缩放，以及聚焦后的方向键平移。普通滚轮仍滚动聊天页面。源码默认折叠，可展开复制；语法错误自动展开源码。暗色切换会重新绘图。渲染任务串行执行，避免全局配置相互覆盖；临时绘图 DOM 完成后清理，过期异步结果不覆盖当前内容。

运行 `bun run test:mermaid:electron` 可在隐藏 Electron 窗口里验证实际 SVG、错误恢复、拖动缩放、触控、键盘、主题切换和流式围栏，并把截图写到 `.pi/mermaid-fixture/diagram.png`。
