/**
 * 简体中文语言包。
 *
 * 这个文件是**类型的基准**：en.ts 声明为 `typeof zhCN`，所以漏译一个 key 会在
 * `bunx tsc --noEmit` 报错，不需要额外的 key 校验脚本。
 *
 * `beui.*` 是 vendored beUI 组件（src/shared/ui/agents/**）的文案。那些组件本该由
 * registry 维护，但它们的文案是硬编码英文，所以本地把它们改成了 t() 调用 ——
 * 改动的文件都登记在 scripts/beui/local-overrides.json 里。
 *
 * 复数：i18next 用 `_one` / `_other` 后缀 + `count` 变量。中文没有复数变化，
 * 两个 key 内容相同（但都写，否则类型与英文包对不上）。
 */
const zhCN = {
  common: {
    loading: "加载中…",
    language: "语言",
    followSystem: "跟随系统",
    followSystemDetail: "当前系统语言：{{locale}}",
    settings: "设置",
  },
  nav: {
    chat: "对话",
    project: "项目",
    automation: "自动化",
    extension: "扩展",
    usage: "统计",
  },
  beui: {
    thinkingShimmer: {
      default: "正在思考…",
    },
    reasoningText: {
      label: "推理中",
      phrases: ["正在思考", "正在阅读上下文", "正在串联线索", "正在组织回答"],
    },
    agentProgress: {
      label: "处理中",
    },
    agentActivity: {
      active: {
        search: "正在搜索网络…",
        tool: "正在运行工具…",
        trace: "正在处理这次执行…",
        mixed: "正在处理…",
        thinking: "正在思考…",
      },
      summary: {
        thoughtFor: "完成思考 {{duration}}",
        searched: "已搜索网络",
        ranTools_one: "运行了 {{count}} 个工具",
        ranTools_other: "运行了 {{count}} 个工具",
        trace: "{{tools}} 次工具调用，{{messages}} 条消息",
        completed_one: "完成了 {{count}} 个步骤",
        completed_other: "完成了 {{count}} 个步骤",
      },
      moreResults: "还有 {{n}} 条",
    },
    todoList: {
      title: "任务清单",
      ariaLabel: "任务清单",
      status: {
        pending: "待处理",
        inProgress: "进行中",
        completed: "已完成",
        cancelled: "已取消",
      },
      progress: "已完成 {{completed}} / {{total}}",
    },
    toolResult: {
      status: {
        running: "运行中",
        success: "已完成",
        error: "失败",
        cancelled: "已取消",
      },
      copy: "复制结果",
      copied: "已复制",
      retry: "重新运行",
    },
    toolApproval: {
      title: "允许运行这个工具吗？",
      status: {
        approving: "批准中",
        approved: "已批准",
        denied: "已拒绝",
        running: "运行中",
        complete: "已完成",
        error: "失败",
        pending: "需要批准",
      },
      viewDetails: "查看详情",
      allowOnce: "允许一次",
      alwaysAllow: "始终允许",
      deny: "拒绝",
    },
    approvalCard: {
      title: "需要批准",
      status: {
        submitting: "提交中",
        approved: "已批准",
        rejected: "已拒绝",
        changesRequested: "已要求修改",
        answered: "已提交回答",
        pending: "需要输入",
      },
      approve: "批准",
      submit: "提交回答",
      placeholder: "补充一条回答…",
      dismiss: "关闭",
      previousQuestion: "上一题",
      nextQuestion: "下一题",
      questionProgress: "第 {{current}} / {{total}} 题",
    },
    imageGeneration: {
      status: {
        queued: "等待生成",
        generating: "正在生成图片",
        refining: "正在完善细节",
        complete: "图片已就绪",
        error: "生成失败",
      },
    },
    codeBlock: {
      writing: "Writing",
      ready: "已完成",
      copy: "复制代码",
      copied: "已复制",
    },
    fileDiff: {
      copy: "复制改动",
      copied: "已复制",
      applying: "正在应用改动",
      applied: "改动已应用",
      label: "文件改动",
    },
    promptInput: {
      placeholder: "让 agent 做点什么…",
      ariaLabel: "输入提示词",
      addToPrompt: "添加到输入",
      chooseModel: "选择模型",
      send: "发送",
      stop: "停止生成",
    },
    streamingResponse: {
      copy: "复制回答",
      copied: "已复制",
      retry: "重新生成",
      helpful: "有帮助",
      notHelpful: "没帮助",
    },
    citations: {
      title: "来源",
      viewCitation: "查看引用 {{index}}",
    },
    message: {
      responding: "正在回复",
      fromUser: "用户消息",
      fromAssistant: "助手消息",
    },
    messageScroller: {
      conversation: "对话",
      navigation: "消息导航",
      message: "消息",
      goTo: "跳转到第 {{index}} / {{total}} 条消息",
    },
    messageBubble: {
      more: "展开",
      less: "收起",
    },
    aiSidebar: {
      ariaLabel: "资源",
      rename: "重命名 {{label}}",
      renameAction: "重命名",
      actions: "{{label}} 的操作",
      moveUp: "上移",
      moveDown: "下移",
      moveInto: "移入 {{label}}",
      moveOut: "移出",
      moveToTop: "移到顶层",
      moveBusy: "请等待当前移动完成。",
      moveFailed: "移动失败，{{label}} 已还原。",
      renameFailed: "重命名失败，{{label}} 已还原。",
      moved: "已把 {{label}} 移到 {{target}} 的{{position}}。",
      movedToTop: "已把 {{label}} 移到顶层。",
      itemFallback: "项目",
      positionBefore: "前面",
      positionInside: "里面",
      positionAfter: "后面",
    },
  },
  extension: {
    library: "资料库",
    plugins: "插件",
    skills: "Skill",
    connects: "连接器",
    new: "新建",
  },
  http: {
    unknownError: "未知错误",
    timeout: "请求超时",
    networkError: "网络异常，请检查后台地址是否能连通",
    requestFailed: "请求失败（HTTP {{status}}）",
  },
};

export default zhCN;
