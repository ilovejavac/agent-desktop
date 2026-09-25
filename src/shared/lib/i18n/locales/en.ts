/**
 * English strings.
 *
 * `typeof zhCN` 是刻意的：中文包是 key 的类型基准，这里漏一个 key、多一个 key、
 * 或把嵌套结构写错，`bunx tsc --noEmit` 都会报错。
 *
 * 这里的文案就是 beUI registry 上游的原文 —— 本地把它们抽出来做成语言包，
 * 而不是继续硬编码在组件里。
 */
import type zhCN from "./zh-CN.ts";

const en: typeof zhCN = {
  common: {
    loading: "Loading…",
    language: "Language",
    followSystem: "Follow system",
    followSystemDetail: "System language: {{locale}}",
    settings: "Settings",
  },
  nav: {
    chat: "Chat",
    project: "Projects",
    automation: "Automation",
    extension: "Extensions",
    usage: "Usage",
  },
  beui: {
    thinkingShimmer: {
      default: "Thinking…",
    },
    reasoningText: {
      label: "Reasoning",
      phrases: [
        "Thinking",
        "Reading the context",
        "Connecting the details",
        "Forming a response",
      ],
    },
    agentProgress: {
      label: "Churning",
    },
    agentActivity: {
      active: {
        search: "Searching the web…",
        tool: "Running tools…",
        trace: "Working through the run…",
        mixed: "Working through it…",
        thinking: "Thinking…",
      },
      summary: {
        thoughtFor: "Thought for {{duration}}",
        searched: "Searched the web",
        ranTools_one: "Ran {{count}} tool",
        ranTools_other: "Ran {{count}} tools",
        trace: "{{tools}} tool calls, {{messages}} messages",
        completed_one: "Completed {{count}} step",
        completed_other: "Completed {{count}} steps",
      },
      moreResults: "+{{n}} more",
    },
    todoList: {
      title: "To-dos",
      ariaLabel: "Agent task list",
      status: {
        pending: "Pending",
        inProgress: "In progress",
        completed: "Completed",
        cancelled: "Cancelled",
      },
      progress: "{{completed}} of {{total}} tasks completed",
    },
    toolResult: {
      status: {
        running: "Running",
        success: "Completed",
        error: "Failed",
        cancelled: "Cancelled",
      },
      copy: "Copy result",
      copied: "Copied",
      retry: "Run again",
    },
    toolApproval: {
      title: "Allow this tool to run?",
      status: {
        approving: "Approving",
        approved: "Approved",
        denied: "Denied",
        running: "Running",
        complete: "Completed",
        error: "Failed",
        pending: "Approval required",
      },
      viewDetails: "View details",
      allowOnce: "Allow once",
      alwaysAllow: "Always allow",
      deny: "Deny",
    },
    approvalCard: {
      title: "Approval required",
      status: {
        submitting: "Submitting",
        approved: "Approved",
        rejected: "Rejected",
        changesRequested: "Changes requested",
        answered: "Response submitted",
        pending: "Input required",
      },
      approve: "Approve",
      submit: "Submit response",
      placeholder: "Add another response…",
      dismiss: "Dismiss",
      previousQuestion: "Previous question",
      nextQuestion: "Next question",
      questionProgress: "Question {{current}} of {{total}}",
    },
    imageGeneration: {
      status: {
        queued: "Waiting to generate",
        generating: "Generating image",
        refining: "Refining details",
        complete: "Image ready",
        error: "Generation failed",
      },
    },
    codeBlock: {
      writing: "Writing",
      ready: "Ready",
      copy: "Copy code",
      copied: "Copied",
    },
    fileDiff: {
      copy: "Copy diff",
      copied: "Copied",
      applying: "Applying changes",
      applied: "Changes applied",
      label: "File changes",
    },
    promptInput: {
      placeholder: "Ask the agent to do something…",
      ariaLabel: "Prompt",
      addToPrompt: "Add to prompt",
      chooseModel: "Choose model",
      send: "Send prompt",
      stop: "Stop generating",
    },
    streamingResponse: {
      copy: "Copy response",
      copied: "Copied",
      retry: "Retry response",
      helpful: "Helpful",
      notHelpful: "Not helpful",
    },
    citations: {
      title: "Sources",
      viewCitation: "View citation {{index}}",
    },
    message: {
      responding: "Responding",
      fromUser: "User message",
      fromAssistant: "Assistant message",
    },
    messageScroller: {
      conversation: "Conversation",
      navigation: "Message navigation",
      message: "Message",
      goTo: "Go to message {{index}} of {{total}}",
    },
    messageBubble: {
      more: "Show more",
      less: "Show less",
    },
    aiSidebar: {
      ariaLabel: "Resources",
      rename: "Rename {{label}}",
      renameAction: "Rename",
      actions: "Actions for {{label}}",
      moveUp: "Move up",
      moveDown: "Move down",
      moveInto: "Move into {{label}}",
      moveOut: "Move out",
      moveToTop: "Move to top level",
      moveBusy: "Wait for the current move to finish.",
      moveFailed: "Move failed. {{label}} was restored.",
      renameFailed: "Rename failed. {{label}} was restored.",
      moved: "Moved {{label}} {{position}} {{target}}.",
      movedToTop: "Moved {{label}} to the top level.",
      itemFallback: "item",
      positionBefore: "before",
      positionInside: "inside",
      positionAfter: "after",
    },
  },
  extension: {
    library: "Library",
    plugins: "Plugins",
    skills: "Skills",
    connects: "Connectors",
    new: "New",
  },
  http: {
    unknownError: "Unknown error",
    timeout: "Request timed out",
    networkError: "Network error — check that the backend address is reachable",
    requestFailed: "Request failed (HTTP {{status}})",
  },
};

export default en;
