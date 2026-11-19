import { type ReactNode, useEffect, useId, useState } from 'react';
import { AgentDisclosure } from '@/shared/ui/agents/agent-disclosure.tsx';
import type { ChatMessage, ChatToolBlock } from '../model/types.ts';

export type ToolGroups = Map<ChatToolBlock, ChatToolBlock[]>;

/** Message and turn boundaries alone do not interrupt a consecutive tool sequence. */
export function groupConsecutiveTools(messages: ChatMessage[]): ToolGroups {
    const groups: ToolGroups = new Map();
    let current: ChatToolBlock[] | undefined;
    for (const message of messages) {
        for (const block of message.blocks) {
            if (message.role !== 'assistant' || block.type !== 'tool') {
                current = undefined;
            } else if (current) {
                current.push(block);
            } else {
                current = [block];
                groups.set(block, current);
            }
        }
        if (message.error || message.role === 'user') current = undefined;
    }
    return groups;
}

function operationLabel(tool: ChatToolBlock): string {
    const name = tool.name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
    if (/(web_?search|search_?web)/.test(name)) return '搜索了 Web';
    if (/(web_?fetch|fetch_?url|browse|browser)/.test(name)) return '浏览了 Web';
    if (/(^|[_.:])(write|edit|patch|apply_patch|create_file)([_.:]|$)/.test(name)) return '编辑了文件';
    if (/(^|[_.:])(read|read_file|list_files|ls)([_.:]|$)/.test(name)) return '读取了文件';
    if (/(^|[_.:])(bash|shell|exec|exec_command|terminal|run_command)([_.:]|$)/.test(name)) return '运行了命令';
    if (/(search|grep|find|^rg$)/.test(name)) return '搜索了内容';
    return tool.name ? `调用了 ${tool.name}` : '调用了工具';
}

export function toolTitle(tool: ChatToolBlock): string {
    const command =
        tool.arguments && typeof tool.arguments === 'object' && 'command' in tool.arguments
            ? String(tool.arguments.command)
            : undefined;
    return command ?? (tool.name || '工具调用');
}

export function ChatToolGroup({ tools, children }: { tools: ChatToolBlock[]; children: ReactNode }) {
    const [open, setOpen] = useState(false);
    const contentId = useId();
    const triggerId = `${contentId}-trigger`;
    const running = tools.some((tool) => tool.status === 'running' || tool.status === 'pending');
    const activeTool = [...tools].reverse().find((tool) => tool.status === 'running') ?? tools.find((tool) => tool.status === 'pending');
    const summary = activeTool ? `正在运行 ${toolTitle(activeTool)}` : [...new Set(tools.map(operationLabel))].join('、');
    useEffect(() => {
        // Each execution phase starts collapsed; users may inspect it while running.
        setOpen(false);
    }, [running]);
    const failed = tools.filter((tool) => tool.status === 'error').length;
    const cancelled = tools.filter((tool) => tool.status === 'cancelled').length;
    return (
        <div data-slot="chat-tool-group" className="w-full min-w-0 text-sm leading-6">
            <button
                id={triggerId}
                type="button"
                aria-expanded={open}
                aria-controls={contentId}
                onClick={() => setOpen(!open)}
                className="flex min-h-6 w-full min-w-0 items-center gap-2 rounded-md text-left text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                <span className="min-w-0 truncate" title={summary}>
                    {summary}
                </span>
                {failed > 0 && <span className="shrink-0 text-destructive">{failed} 个失败</span>}
                {cancelled > 0 && <span className="shrink-0">{cancelled} 个已取消</span>}
            </button>
            <AgentDisclosure id={contentId} role="region" aria-labelledby={triggerId} open={open} animateHeight>
                <div className="space-y-1 py-0.5">{children}</div>
            </AgentDisclosure>
        </div>
    );
}
