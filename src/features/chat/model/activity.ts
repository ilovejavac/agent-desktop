import type { ChatActivity, ChatEvent, ChatState, ChatToolBlock } from './types.ts';

const TOOL_PHRASES: [RegExp, string[]][] = [
    [/(memory|recall)/, ['检索记忆中', '找找线索', '正在查找相关记忆', '回顾一下已有信息', '正在从记忆中寻找相关上下文', '等记忆检索返回']],
    [/(test|spec|pytest|junit)/, ['运行测试中', '验证中', '正在验证测试用例', '等测试跑完', '正在等待本次测试的执行结果', '看看测试反馈']],
    [/(build|compile|bundle)/, ['构建项目中', '构建中', '正在编译项目', '等构建完成', '正在等待项目构建的执行结果', '看看构建反馈']],
    [
        /(install|add_package|package_add)/,
        ['安装依赖中', '安装中', '正在处理项目依赖', '等安装完成', '正在等待项目依赖的安装结果', '依赖处理中'],
    ],
    [
        /(database|query_sql|sql_query|query_db)/,
        ['查询数据中', '查询中', '正在执行数据查询', '等查询结果', '正在等待数据库返回本次查询', '数据查询进行中'],
    ],
    [
        /(git|version_control)/,
        ['检查版本状态', '版本处理中', '正在执行版本操作', '正在读取版本信息', '正在等待本次版本操作的结果', '等版本工具返回'],
    ],
    [
        /(generate_image|image_gen|imagegen)/,
        ['生成图像中', '生成中', '正在处理图像请求', '等图像生成完成', '正在等待本次图像生成的结果', '图像工具处理中'],
    ],
    [
        /(spawn_agent|delegate|create_task)/,
        ['启动子任务中', '任务处理中', '正在处理子任务', '等任务反馈', '正在等待子任务返回处理结果', '子任务还在继续'],
    ],
    [/(download)/, ['下载文件中', '下载中', '正在接收文件', '等文件传输完成', '正在等待本次文件下载的结果', '文件接收中']],
    [/(upload)/, ['上传文件中', '上传中', '正在传输文件', '等上传结果', '正在等待本次文件上传完成', '文件传输中']],
    [/(search|grep|find|^rg$)/, ['搜索中', '找找线索', '正在检索相关信息', '等搜索结果', '正在查找与当前问题相关的内容', '看看能找到什么']],
    [
        /(web_?fetch|fetch_?url|browse|browser)/,
        ['浏览网页中', '网页读取中', '正在读取网页内容', '等网页反馈', '正在等待网页内容加载完成', '看看页面里有什么'],
    ],
    [
        /(^|[_.:])(write|edit|patch|apply_patch|create_file)([_.:]|$)/,
        ['编辑文件中', '修改中', '正在应用文件修改', '等文件操作结果', '正在等待这次文件修改完成', '文件工具处理中'],
    ],
    [
        /(^|[_.:])(read|read_file|list_files|ls)([_.:]|$)/,
        ['读取文件中', '读取中', '正在查看文件内容', '等文件读取结果', '正在读取当前任务需要的文件内容', '看看文件里有什么'],
    ],
    [
        /(^|[_.:])(bash|shell|exec|exec_command|terminal|run_command)([_.:]|$)/,
        ['运行命令中', '执行中', '正在执行命令', '等命令输出', '正在等待这条命令的执行结果', '命令还在运行'],
    ],
];

const PHASE_PHRASES = {
    preparing: ['准备中', '稍等片刻', '正在等待模型响应', '正在准备处理请求', '正在等待本次请求的第一条响应', '马上开始处理'],
    thinking: [
        '思考中',
        '理理思路',
        '正在分析问题',
        '换个角度想一想',
        '正在结合上下文推敲处理思路',
        '仔细想想下一步',
        '梳理问题里的关键点',
    ],
    'tool-pending': ['准备调用工具', '准备中', '正在生成工具参数', '整理一下调用信息', '正在为下一次工具调用准备参数', '工具请求准备中'],
    'preparing-answer': ['准备回答', '组织语言中', '正在组织回答思路', '正在等待后续内容', '正在准备接下来要输出的内容', '整理一下再继续'],
    answering: ['正在回答', '继续输出', '正在生成回答内容', '回答还在继续', '正在把本次回答逐步呈现出来', '一点点展开说明'],
    finishing: ['正在收尾', '收尾中', '正在完成本次响应', '等待执行结束', '正在等待这次执行的结束确认', '等最后的完成信号'],
    retrying: ['正在重试', '再试一次', '正在重新请求模型', '等待重试结果', '正在等待重新发起的请求返回', '重新建立响应中'],
};

/** Alternatives describe the same activity; a timer never invents a new execution phase. */
export function activityPhrases(activity?: ChatActivity): string[] {
    if (!activity || activity.phase !== 'tool') return PHASE_PHRASES[activity?.phase ?? 'preparing'];
    const name = activity.toolName.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
    return (
        TOOL_PHRASES.find(([pattern]) => pattern.test(name))?.[1] ?? [
            activity.toolName ? `正在调用 ${activity.toolName}` : '调用工具中',
            '执行中',
            '等待工具反馈',
            '工具还在处理',
            '正在等待本次工具调用返回结果',
            '等工具返回再继续',
        ]
    );
}

export function toolActivityLabel(toolName: string): string {
    return activityPhrases({ phase: 'tool', toolName })[0];
}

export function activityLabel(activity?: ChatActivity): string {
    return activityPhrases(activity)[0];
}

/** Only start/delta/end events change the phase; there is no presumed phase order. */
export function nextActivity(state: ChatState, event: ChatEvent): ChatActivity | undefined {
    if (state.status !== 'running') return undefined;
    const currentTools = state.messages
        .slice(state.runStart)
        .flatMap((message) => message.blocks)
        .filter((block): block is ChatToolBlock => block.type === 'tool');
    const running = [...currentTools].reverse().find((tool) => tool.status === 'running');
    const afterTool = (): ChatActivity => (running ? { phase: 'tool', toolName: running.name } : { phase: 'preparing-answer' });
    if (event.type === 'agent_start') return state.activity ?? { phase: 'preparing' };
    if (event.type === 'turn_start')
        return running
            ? afterTool()
            : {
                  phase: state.messages.slice(state.runStart).some((message) => message.role === 'assistant')
                      ? 'preparing-answer'
                      : 'preparing',
              };
    if (event.type === 'tool_execution_start' || event.type === 'tool_execution_update') {
        return { phase: 'tool', toolName: currentTools.find((tool) => tool.toolCallId === event.toolCallId)?.name ?? event.toolName ?? '' };
    }
    if (event.type === 'tool_execution_end' || event.message?.role === 'toolResult') return afterTool();
    const update = event.assistantMessageEvent;
    if (event.type === 'message_update' && update) {
        if (/^thinking_(start|delta)$/.test(update.type)) return { phase: 'thinking' };
        if (update.type === 'thinking_end' || update.type === 'text_start') return { phase: 'preparing-answer' };
        if (update.type === 'text_delta') return { phase: 'answering' };
        if (update.type === 'text_end') return { phase: 'finishing' };
        if (/^toolcall_(start|delta|end)$/.test(update.type)) return { phase: 'tool-pending' };
    }
    if (event.type === 'message_end' && event.message?.role === 'assistant') {
        if (currentTools.some((tool) => tool.status === 'pending' || tool.status === 'running')) {
            return running ? afterTool() : { phase: 'tool-pending' };
        }
        return { phase: event.message.stopReason === 'toolUse' ? 'preparing-answer' : 'finishing' };
    }
    if (event.type === 'agent_end' && event.willRetry) return { phase: 'retrying' };
    return state.activity;
}
