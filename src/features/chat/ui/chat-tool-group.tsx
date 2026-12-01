import { type ReactNode, useEffect, useId, useState } from 'react';
import { AgentDisclosure } from '@/shared/ui/agents/agent-disclosure.tsx';
import type { ChatMessage, ChatToolBlock } from '../model/types.ts';

interface ToolGroup {
    tools: ChatToolBlock[];
    followedByContent: boolean;
}

export type ToolGroups = Map<ChatToolBlock, ToolGroup>;

/** Message and turn boundaries alone do not interrupt a consecutive tool sequence. */
export function groupConsecutiveTools(messages: ChatMessage[]): ToolGroups {
    const groups: ToolGroups = new Map();
    let current: ToolGroup | undefined;
    for (const message of messages) {
        if (message.role !== 'assistant') {
            current = undefined;
            continue;
        }
        for (const block of message.blocks) {
            if (block.type !== 'tool') {
                if (block.type !== 'image' && !block.text.trim()) continue;
                if (current) current.followedByContent = true;
                current = undefined;
            } else if (current) {
                current.tools.push(block);
            } else {
                current = { tools: [block], followedByContent: false };
                groups.set(block, current);
            }
        }
        if (message.error) current = undefined;
    }
    return groups;
}

export function toolTitle(tool: ChatToolBlock): string {
    const command =
        tool.arguments && typeof tool.arguments === 'object' && 'command' in tool.arguments ? String(tool.arguments.command) : undefined;
    return command ?? (tool.name || '工具调用');
}

export function ChatToolGroup({ group: { tools, followedByContent }, children }: { group: ToolGroup; children: ReactNode }) {
    const [open, setOpen] = useState(false);
    const contentId = useId();
    const triggerId = `${contentId}-trigger`;
    const runningTool = tools.findLast((tool) => tool.status === 'running');
    const pendingTool = tools.find((tool) => tool.status === 'pending');
    const running = Boolean(runningTool || pendingTool);
    let lastCompleted: ChatToolBlock | undefined;
    for (const tool of tools) {
        if (tool.status !== 'success' && tool.status !== 'error') continue;
        if (!lastCompleted || (tool.completionOrder ?? 0) >= (lastCompleted.completionOrder ?? 0)) lastCompleted = tool;
    }
    const activeTool = runningTool ?? (lastCompleted ? undefined : pendingTool);
    let summary = '执行了工具';
    if (activeTool) summary = `正在运行 ${toolTitle(activeTool)}`;
    else if (lastCompleted && !followedByContent) summary = `执行了 ${toolTitle(lastCompleted)}`;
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
