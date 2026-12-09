/**
 * 全站文案：**一个文件**，按 key 组织，每个 key 自带全部语言。
 *
 * 形态（key 在前、语言在后）：
 *   common: {
 *     loading: { "zh-CN": "加载中…", en: "Loading…" },
 *   }
 *
 * 为什么这么写：加一条文案只动一处，不用在多个语言包之间来回对齐（以前是
 * zh-CN.ts 当类型基准、en.ts 是 `typeof zhCN`，两边必须逐行同步）。
 *
 * 漏译仍然编译不过：整个对象标注为 `Messages`，每个叶子是 `Localized<...>`
 * —— 它是一个映射类型，要求 `Locale` 里的每个语言都在 —— 所以少写一个语言、
 * 多写一个语言、或者把嵌套结构写错，`bunx tsc --noEmit` 都会直接报错。
 *
 * 初始化时由下面的 `resources` 翻转成 i18next 需要的形态：
 *   { "zh-CN": { translation: {...} }, en: { translation: {...} } }
 *
 * `beui.*` 是 vendored beUI 组件（src/shared/ui/agents/**）的文案。那些组件本该由
 * registry 维护，但它们的文案是硬编码英文，所以本地把它们改成了 t() 调用 ——
 * 改动的文件都登记在 scripts/beui/local-overrides.json 里。
 *
 * 复数：i18next 用 `_one` / `_other` 后缀 + `count` 变量。中文没有复数变化，
 * 两个 key 内容相同（但都要写，否则类型与「每个语言都必须有」的约束对不上）。
 */
import { type Locale, LOCALES } from './types.ts';

/** 一条文案的值：字符串，或字符串数组（如 reasoningText.phrases）。 */
type MessageValue = string | readonly string[];

/** 一个 key 的全部语言文案。缺任何一个受支持的语言都是类型错误。 */
type Localized<T> = { [L in Locale]: T };

/** 文案树：每个节点要么是「带全部语言的叶子」，要么是继续往下嵌套的目录。 */
type Messages = { [key: string]: Localized<MessageValue> | Messages };

/** 判断节点是「叶子」（恰好由语言码组成）还是「目录」（继续嵌套）。 */
function isLocalized(node: Localized<MessageValue> | Messages): node is Localized<MessageValue> {
    const keys = Object.keys(node);
    return keys.length === LOCALES.length && LOCALES.every((locale) => keys.includes(locale));
}

/** 把 key-在前的文案树，翻转成某个语言下 i18next 的嵌套 translation。 */
function toTranslation(node: Messages, locale: Locale): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
        out[key] = isLocalized(value) ? value[locale] : toTranslation(value, locale);
    }
    return out;
}

const messages: Messages = {
    chat: {
        newSession: { 'zh-CN': '新对话', en: 'New chat' },
        welcome: { 'zh-CN': '今天想做点什么？', en: 'What would you like to work on?' },
        resume: { 'zh-CN': '继续执行', en: 'Continue' },
        resumeUnavailable: { 'zh-CN': '执行上下文不可用，可以输入新消息', en: 'Run context is unavailable. You can send a new message.' },
        modelSelector: { 'zh-CN': '模型', en: 'Model' },
        thinkingSelector: { 'zh-CN': '思考', en: 'Thinking' },
        modelRequired: { 'zh-CN': '请先在设置中添加 AI 模型配置。', en: 'Add an AI model profile in Settings before sending a message.' },
        addAttachment: { 'zh-CN': '添加附件', en: 'Add attachments' },
        commands: {
            label: { 'zh-CN': '聊天命令', en: 'Chat commands' },
            empty: { 'zh-CN': '没有匹配的命令', en: 'No matching commands' },
        },
        contextMeter: {
            trigger: {
                'zh-CN': '当前上下文用量 {used} / {limit} token（{percent}%）',
                en: 'Context usage: {used} of {limit} tokens ({percent}%)',
            },
            collapse: { 'zh-CN': '收起 token 用量明细', en: 'Hide token usage breakdown' },
            tokens: { 'zh-CN': '/ {limit} token', en: '/ {limit} tokens' },
            free: { 'zh-CN': '剩余', en: 'Remaining' },
            warning: { 'zh-CN': '上下文用量接近上限', en: 'Context usage is near the limit' },
            danger: { 'zh-CN': '上下文空间即将用尽', en: 'The context window is nearly full' },
            warningReached: { 'zh-CN': '上下文已使用 {percent}%', en: 'Context usage reached {percent}%' },
            input: { 'zh-CN': '输入', en: 'Input' },
            output: { 'zh-CN': '输出', en: 'Output' },
            cacheRead: { 'zh-CN': '缓存读取', en: 'Cache read' },
            cacheWrite: { 'zh-CN': '缓存写入', en: 'Cache write' },
            total: { 'zh-CN': '上下文用量', en: 'Context usage' },
        },
        sessionRunning: { 'zh-CN': '对话运行中', en: 'Conversation running' },
        sessionListError: { 'zh-CN': '无法加载会话列表', en: 'Could not load conversations' },
        sessionActionsFor: { 'zh-CN': '「{{title}}」的操作', en: 'Actions for “{{title}}”' },
        deleteSession: { 'zh-CN': '删除对话', en: 'Delete conversation' },
        deleteSessionError: { 'zh-CN': '无法删除对话，请重试。', en: 'Could not delete the conversation. Try again.' },
        newSessionError: { 'zh-CN': '无法开始对话：{{error}}', en: 'Could not start the conversation: {{error}}' },
        mermaid: {
            diagram: { 'zh-CN': 'Mermaid 图表', en: 'Mermaid diagram' },
            loading: { 'zh-CN': '正在绘制图表…', en: 'Rendering diagram…' },
            error: { 'zh-CN': '图表无法渲染，请查看源码。', en: 'Unable to render diagram. View the source below.' },
            source: { 'zh-CN': '查看图表源码', en: 'View diagram source' },
            controls: { 'zh-CN': '图表缩放控件', en: 'Diagram zoom controls' },
            zoomIn: { 'zh-CN': '放大图表', en: 'Zoom in' },
            zoomOut: { 'zh-CN': '缩小图表', en: 'Zoom out' },
            reset: { 'zh-CN': '重置并适应窗口', en: 'Reset and fit to view' },
            viewport: { 'zh-CN': '可拖动缩放的图表', en: 'Interactive diagram' },
            hint: {
                'zh-CN': '拖动平移 · Ctrl/⌘ + 滚轮或双指捏合缩放 · 双击放大 · 方向键平移',
                en: 'Drag to pan · Ctrl/⌘ + wheel or pinch to zoom · Double-click to zoom · Arrow keys to pan',
            },
        },
    },
    common: {
        loading: { 'zh-CN': '加载中…', en: 'Loading…' },
        language: { 'zh-CN': '语言', en: 'Language' },
        aiModels: { 'zh-CN': 'AI 模型', en: 'AI models' },
        aiModelsDetail: {
            'zh-CN': '管理模型接口、密钥和推理参数。密钥保存在本机，不会返回到界面。',
            en: 'Manage model endpoints, keys, and inference settings. Keys stay on this device and are never sent back to the interface.',
        },
        modelConnection: { 'zh-CN': '连接与模型', en: 'Connection and model' },
        modelConnectionDetail: {
            'zh-CN': '设置服务协议、接口地址和上游模型。',
            en: 'Configure the provider protocol, endpoint, and upstream model.',
        },
        modelParameters: { 'zh-CN': '推理参数', en: 'Inference parameters' },
        modelParametersDetail: {
            'zh-CN': '设置工作目录、上下文容量和默认思考强度。',
            en: 'Set the working directory, context capacity, and default thinking level.',
        },
        modelName: { 'zh-CN': '显示名称', en: 'Display name' },
        modelId: { 'zh-CN': '配置 ID', en: 'Profile ID' },
        protocol: { 'zh-CN': 'API 协议', en: 'API protocol' },
        apiUrl: { 'zh-CN': 'API 地址', en: 'API URL' },
        modelIdentifier: { 'zh-CN': '模型 ID', en: 'Model identifier' },
        apiKey: { 'zh-CN': 'API Key', en: 'API key' },
        apiKeyConfigured: { 'zh-CN': '已配置密钥', en: 'Key configured' },
        apiKeyNotConfigured: { 'zh-CN': '未配置密钥', en: 'No key configured' },
        apiKeyPlaceholder: { 'zh-CN': '留空以保留当前密钥', en: 'Leave blank to keep the current key' },
        clearApiKey: { 'zh-CN': '清除密钥', en: 'Clear key' },
        workingDirectory: { 'zh-CN': '工作目录', en: 'Working directory' },
        contextWindow: { 'zh-CN': '上下文长度', en: 'Context window' },
        maxTokens: { 'zh-CN': '最大输出 Token', en: 'Maximum output tokens' },
        maxTokensPresetHint: {
            'zh-CN': '可选档位随上下文长度自动调整，输入与输出之和不超过上下文。',
            en: 'Presets adjust to the context window; input plus output stays within it.',
        },
        thinkingLevel: { 'zh-CN': '默认思考强度', en: 'Default thinking level' },
        inputModality: { 'zh-CN': '输入模态', en: 'Input modalities' },
        inputText: { 'zh-CN': '纯文本', en: 'Text only' },
        inputTextImage: { 'zh-CN': '文本 + 图片', en: 'Text and images' },
        reasoningSupport: { 'zh-CN': '推理支持', en: 'Reasoning support' },
        reasoningSupported: { 'zh-CN': '支持', en: 'Supported' },
        reasoningUnsupported: { 'zh-CN': '不支持', en: 'Not supported' },
        capabilityAuto: { 'zh-CN': '自动推断', en: 'Auto (infer)' },
        discoverModels: { 'zh-CN': '发现可用模型', en: 'Discover available models' },
        discoveringModels: { 'zh-CN': '正在发现模型…', en: 'Discovering models…' },
        discoveredModels: { 'zh-CN': '已发现模型', en: 'Discovered models' },
        discoveredModelsCount: { 'zh-CN': '已发现 {{count}} 个模型', en: '{{count}} models discovered' },
        noDiscoveredModels: { 'zh-CN': '上游没有返回可用模型。', en: 'The provider returned no available models.' },
        modelDiscoveryError: { 'zh-CN': '发现模型失败：{{error}}', en: 'Model discovery failed: {{error}}' },
        modelDiscoveryHttpError: {
            'zh-CN': '上游请求失败（HTTP {{status}}），请检查协议、地址和密钥。',
            en: 'Provider request failed (HTTP {{status}}). Check the protocol, URL, and API key.',
        },
        addModel: { 'zh-CN': '添加模型', en: 'Add model' },
        saveModel: { 'zh-CN': '保存配置', en: 'Save profile' },
        saved: { 'zh-CN': '已保存', en: 'Saved' },
        makeDefault: { 'zh-CN': '设为默认模型', en: 'Set as default' },
        defaultModel: { 'zh-CN': '默认', en: 'Default' },
        removeModel: { 'zh-CN': '删除模型配置', en: 'Delete model profile' },
        removeModelConfirm: {
            'zh-CN': '删除模型配置「{{name}}」？',
            en: 'Delete the model profile “{{name}}”?',
        },
        noModels: { 'zh-CN': '还没有模型配置。', en: 'No model profiles yet.' },
        modelLoadError: { 'zh-CN': '无法读取模型配置', en: 'Could not load model profiles' },
        modelSaveError: {
            'zh-CN': '无法保存模型配置：{{error}}',
            en: 'Could not save the model profile: {{error}}',
        },
        modelDeleteError: {
            'zh-CN': '无法删除模型配置：{{error}}',
            en: 'Could not delete the model profile: {{error}}',
        },
        modelSave: { 'zh-CN': '保存', en: 'Save' },
        thinkingNone: { 'zh-CN': '关闭', en: '关闭' },
        thinkingLow: { 'zh-CN': '轻度', en: '轻度' },
        thinkingMedium: { 'zh-CN': '中', en: '中' },
        thinkingHigh: { 'zh-CN': '高', en: '高' },
        thinkingExtraHigh: { 'zh-CN': '极高', en: '极高' },
        thinkingMax: { 'zh-CN': 'Max', en: 'Max' },
        thinkingUltra: { 'zh-CN': 'Ultra', en: 'Ultra' },
        followSystem: { 'zh-CN': '跟随系统', en: 'Follow system' },
        followSystemDetail: {
            'zh-CN': '当前系统语言：{{locale}}',
            en: 'System language: {{locale}}',
        },
        settings: { 'zh-CN': '设置', en: 'Settings' },
    },
    nav: {
        chat: { 'zh-CN': '对话', en: 'Chat' },
        project: { 'zh-CN': '项目', en: 'Projects' },
        settings: { 'zh-CN': '设置', en: 'Settings' },
        automation: { 'zh-CN': '自动化', en: 'Automation' },
        extension: { 'zh-CN': '扩展', en: 'Extensions' },
        usage: { 'zh-CN': '统计', en: 'Usage' },
    },
    beui: {
        thinkingShimmer: {
            default: { 'zh-CN': '正在思考…', en: 'Thinking…' },
        },
        reasoningText: {
            label: { 'zh-CN': '推理中', en: 'Reasoning' },
            phrases: {
                'zh-CN': ['正在思考', '正在阅读上下文', '正在串联线索', '正在组织回答'],
                en: ['Thinking', 'Reading the context', 'Connecting the details', 'Forming a response'],
            },
        },
        agentProgress: {
            label: { 'zh-CN': '处理中', en: 'Churning' },
        },
        agentActivity: {
            active: {
                search: { 'zh-CN': '正在搜索网络…', en: 'Searching the web…' },
                tool: { 'zh-CN': '正在运行工具…', en: 'Running tools…' },
                trace: { 'zh-CN': '正在处理这次执行…', en: 'Working through the run…' },
                mixed: { 'zh-CN': '正在处理…', en: 'Working through it…' },
                thinking: { 'zh-CN': '正在思考…', en: 'Thinking…' },
            },
            summary: {
                thoughtFor: { 'zh-CN': '完成思考 {{duration}}', en: 'Thought for {{duration}}' },
                searched: { 'zh-CN': '已搜索网络', en: 'Searched the web' },
                ranTools_one: { 'zh-CN': '运行了 {{count}} 个工具', en: 'Ran {{count}} tool' },
                ranTools_other: { 'zh-CN': '运行了 {{count}} 个工具', en: 'Ran {{count}} tools' },
                trace: {
                    'zh-CN': '{{tools}} 次工具调用，{{messages}} 条消息',
                    en: '{{tools}} tool calls, {{messages}} messages',
                },
                completed_one: { 'zh-CN': '完成了 {{count}} 个步骤', en: 'Completed {{count}} step' },
                completed_other: { 'zh-CN': '完成了 {{count}} 个步骤', en: 'Completed {{count}} steps' },
            },
            moreResults: { 'zh-CN': '还有 {{n}} 条', en: '+{{n}} more' },
        },
        todoList: {
            title: { 'zh-CN': '任务清单', en: 'To-dos' },
            ariaLabel: { 'zh-CN': '任务清单', en: 'Agent task list' },
            status: {
                pending: { 'zh-CN': '待处理', en: 'Pending' },
                inProgress: { 'zh-CN': '进行中', en: 'In progress' },
                completed: { 'zh-CN': '已完成', en: 'Completed' },
                cancelled: { 'zh-CN': '已取消', en: 'Cancelled' },
            },
            progress: {
                'zh-CN': '已完成 {{completed}} / {{total}}',
                en: '{{completed}} of {{total}} tasks completed',
            },
        },
        toolResult: {
            status: {
                running: { 'zh-CN': '运行中', en: 'Running' },
                success: { 'zh-CN': '已完成', en: 'Completed' },
                error: { 'zh-CN': '失败', en: 'Failed' },
                cancelled: { 'zh-CN': '已取消', en: 'Cancelled' },
            },
            copy: { 'zh-CN': '复制结果', en: 'Copy result' },
            copied: { 'zh-CN': '已复制', en: 'Copied' },
            retry: { 'zh-CN': '重新运行', en: 'Run again' },
        },
        toolApproval: {
            title: { 'zh-CN': '允许运行这个工具吗？', en: 'Allow this tool to run?' },
            status: {
                approving: { 'zh-CN': '批准中', en: 'Approving' },
                approved: { 'zh-CN': '已批准', en: 'Approved' },
                denied: { 'zh-CN': '已拒绝', en: 'Denied' },
                running: { 'zh-CN': '运行中', en: 'Running' },
                complete: { 'zh-CN': '已完成', en: 'Completed' },
                error: { 'zh-CN': '失败', en: 'Failed' },
                pending: { 'zh-CN': '需要批准', en: 'Approval required' },
            },
            viewDetails: { 'zh-CN': '查看详情', en: 'View details' },
            allowOnce: { 'zh-CN': '允许一次', en: 'Allow once' },
            alwaysAllow: { 'zh-CN': '始终允许', en: 'Always allow' },
            deny: { 'zh-CN': '拒绝', en: 'Deny' },
        },
        approvalCard: {
            title: { 'zh-CN': '需要批准', en: 'Approval required' },
            status: {
                submitting: { 'zh-CN': '提交中', en: 'Submitting' },
                approved: { 'zh-CN': '已批准', en: 'Approved' },
                rejected: { 'zh-CN': '已拒绝', en: 'Rejected' },
                changesRequested: { 'zh-CN': '已要求修改', en: 'Changes requested' },
                answered: { 'zh-CN': '已提交回答', en: 'Response submitted' },
                pending: { 'zh-CN': '需要输入', en: 'Input required' },
            },
            approve: { 'zh-CN': '批准', en: 'Approve' },
            submit: { 'zh-CN': '提交回答', en: 'Submit response' },
            placeholder: { 'zh-CN': '补充一条回答…', en: 'Add another response…' },
            dismiss: { 'zh-CN': '关闭', en: 'Dismiss' },
            previousQuestion: { 'zh-CN': '上一题', en: 'Previous question' },
            nextQuestion: { 'zh-CN': '下一题', en: 'Next question' },
            questionProgress: {
                'zh-CN': '第 {{current}} / {{total}} 题',
                en: 'Question {{current}} of {{total}}',
            },
        },
        imageGeneration: {
            status: {
                queued: { 'zh-CN': '等待生成', en: 'Waiting to generate' },
                generating: { 'zh-CN': '正在生成图片', en: 'Generating image' },
                refining: { 'zh-CN': '正在完善细节', en: 'Refining details' },
                complete: { 'zh-CN': '图片已就绪', en: 'Image ready' },
                error: { 'zh-CN': '生成失败', en: 'Generation failed' },
            },
        },
        codeBlock: {
            // 上游 beUI 这里就是英文（"Writing" 表示「正在写入」），中文包刻意保持一致
            writing: { 'zh-CN': 'Writing', en: 'Writing' },
            ready: { 'zh-CN': '已完成', en: 'Ready' },
            copy: { 'zh-CN': '复制代码', en: 'Copy code' },
            copied: { 'zh-CN': '已复制', en: 'Copied' },
        },
        fileDiff: {
            copy: { 'zh-CN': '复制改动', en: 'Copy diff' },
            copied: { 'zh-CN': '已复制', en: 'Copied' },
            applying: { 'zh-CN': '正在应用改动', en: 'Applying changes' },
            applied: { 'zh-CN': '改动已应用', en: 'Changes applied' },
            label: { 'zh-CN': '文件改动', en: 'File changes' },
        },
        promptInput: {
            placeholder: { 'zh-CN': '让 agent 做点什么…', en: 'Ask the agent to do something…' },
            ariaLabel: { 'zh-CN': '输入提示词', en: 'Prompt' },
            addToPrompt: { 'zh-CN': '添加到输入', en: 'Add to prompt' },
            chooseModel: { 'zh-CN': '选择模型', en: 'Choose model' },
            send: { 'zh-CN': '发送', en: 'Send prompt' },
            stop: { 'zh-CN': '停止生成', en: 'Stop generating' },
        },
        streamingResponse: {
            copy: { 'zh-CN': '复制回答', en: 'Copy response' },
            copied: { 'zh-CN': '已复制', en: 'Copied' },
            retry: { 'zh-CN': '重新生成', en: 'Retry response' },
        },
        citations: {
            title: { 'zh-CN': '来源', en: 'Sources' },
            viewCitation: { 'zh-CN': '查看引用 {{index}}', en: 'View citation {{index}}' },
        },
        message: {
            responding: { 'zh-CN': '正在回复', en: 'Responding' },
            fromUser: { 'zh-CN': '用户消息', en: 'User message' },
            fromAssistant: { 'zh-CN': '助手消息', en: 'Assistant message' },
        },
        messageScroller: {
            conversation: { 'zh-CN': '对话', en: 'Conversation' },
            navigation: { 'zh-CN': '消息导航', en: 'Message navigation' },
            message: { 'zh-CN': '消息', en: 'Message' },
            goTo: { 'zh-CN': '跳转到第 {{index}} / {{total}} 条消息', en: 'Go to message {{index}} of {{total}}' },
        },
        messageBubble: {
            more: { 'zh-CN': '展开', en: 'Show more' },
            less: { 'zh-CN': '收起', en: 'Show less' },
        },
        aiSidebar: {
            ariaLabel: { 'zh-CN': '资源', en: 'Resources' },
            rename: { 'zh-CN': '重命名 {{label}}', en: 'Rename {{label}}' },
            renameAction: { 'zh-CN': '重命名', en: 'Rename' },
            actions: { 'zh-CN': '{{label}} 的操作', en: 'Actions for {{label}}' },
            moveUp: { 'zh-CN': '上移', en: 'Move up' },
            moveDown: { 'zh-CN': '下移', en: 'Move down' },
            moveInto: { 'zh-CN': '移入 {{label}}', en: 'Move into {{label}}' },
            moveOut: { 'zh-CN': '移出', en: 'Move out' },
            moveToTop: { 'zh-CN': '移到顶层', en: 'Move to top level' },
            moveBusy: { 'zh-CN': '请等待当前移动完成。', en: 'Wait for the current move to finish.' },
            moveFailed: { 'zh-CN': '移动失败，{{label}} 已还原。', en: 'Move failed. {{label}} was restored.' },
            renameFailed: {
                'zh-CN': '重命名失败，{{label}} 已还原。',
                en: 'Rename failed. {{label}} was restored.',
            },
            moved: { 'zh-CN': '已把 {{label}} 移到 {{target}} 的{{position}}。', en: 'Moved {{label}} {{position}} {{target}}.' },
            movedToTop: { 'zh-CN': '已把 {{label}} 移到顶层。', en: 'Moved {{label}} to the top level.' },
            itemFallback: { 'zh-CN': '项目', en: 'item' },
            positionBefore: { 'zh-CN': '前面', en: 'before' },
            positionInside: { 'zh-CN': '里面', en: 'inside' },
            positionAfter: { 'zh-CN': '后面', en: 'after' },
        },
    },
    extension: {
        library: { 'zh-CN': '资料', en: 'Library' },
        plugins: { 'zh-CN': '插件', en: 'Plugins' },
        skills: { 'zh-CN': '技能', en: 'Skills' },
        connects: { 'zh-CN': '连接器', en: 'Connectors' },
        new: { 'zh-CN': '新建', en: 'New' },
    },
    http: {
        unknownError: { 'zh-CN': '未知错误', en: 'Unknown error' },
        timeout: { 'zh-CN': '请求超时', en: 'Request timed out' },
        networkError: {
            'zh-CN': '网络异常，请检查后台地址是否能连通',
            en: 'Network error — check that the backend address is reachable',
        },
        requestFailed: { 'zh-CN': '请求失败（HTTP {{status}}）', en: 'Request failed (HTTP {{status}})' },
    },
};

/**
 * i18next 初始化用的 `resources`。
 * 由 `LOCALES` 派生，加语言时只改 types.ts 的 LOCALES，这里自动跟上（少语言会报类型错）。
 */
export const resources = Object.fromEntries(LOCALES.map((locale) => [locale, { translation: toTranslation(messages, locale) }])) as Record<
    Locale,
    { translation: Record<string, unknown> }
>;

export { messages };
