import type {
    ChatBlock,
    ChatBlockStatus,
    ChatContent,
    ChatEvent,
    ChatMessage,
    ChatMessageEnd,
    ChatState,
    ChatToolBlock,
    ChatToolResult,
    ChatWireMessage,
} from './types.ts';
import { nextActivity } from './activity.ts';

export function createChatState(): ChatState {
    return { messages: [], runs: [], status: 'idle', turn: 0, nextMessage: 0, runStart: 0 };
}

function startRun(state: ChatState, now: () => number): ChatState {
    // ChatSession starts locally before a source may emit its own agent_start.
    if (state.runs.at(-1)?.status === 'running') return state;
    return {
        ...state,
        runStart: state.messages.length,
        runs: [...state.runs, { startMessage: state.messages.length, startedAt: now(), status: 'running' }],
    };
}

function newMessage(state: ChatState, role: ChatMessage['role'], wireId?: string): ChatMessage {
    const message: ChatMessage = { id: `message-${state.nextMessage++}`, wireId, role, turn: state.turn, blocks: [], status: 'streaming' };
    state.messages.push(message);
    return message;
}

function editMessage(state: ChatState, id: string): ChatMessage {
    const index = state.messages.findIndex((message) => message.id === id);
    const message = state.messages[index];
    return (state.messages[index] = { ...message, blocks: message.blocks.map((block) => ({ ...block })) });
}

function wireId(message: ChatMessageEnd | ChatWireMessage): string | undefined {
    // Providers may attach responseId only at message_end; timestamp stays stable.
    return message.timestamp === undefined ? message.responseId : `${message.role}:${message.timestamp}`;
}

function assistantMessage(state: ChatState): ChatMessage {
    const active = state.messages.find((message) => message.id === state.activeMessageId && message.role === 'assistant');
    if (active) return editMessage(state, active.id);
    const message = newMessage(state, 'assistant');
    state.activeMessageId = message.id;
    return message;
}

function toolBlock(index: number, id: string, name = ''): ChatToolBlock {
    return { type: 'tool', index, toolCallId: id, name, argumentsText: '', output: '', status: 'pending' };
}

function completeTool(state: ChatState, tool: ChatToolBlock, isError?: boolean): void {
    tool.status = isError ? 'error' : 'success';
    if (tool.completionOrder === undefined) {
        state.toolCompletionSequence = (state.toolCompletionSequence ?? 0) + 1;
        tool.completionOrder = state.toolCompletionSequence;
    }
}

function resultText(result: ChatToolResult): string {
    const text = result.content
        ?.filter((part) => part.type === 'text')
        .map((part) => part.text ?? '')
        .join('');
    if (text) return text;
    const output = result.structuredContent?.output;
    return typeof output === 'string' ? output : result.structuredContent ? JSON.stringify(result.structuredContent, null, 2) : '';
}

function findTool(state: ChatState, id: string, name?: string): ChatToolBlock {
    for (const message of state.messages.slice(state.runStart)) {
        if (message.blocks.some((block) => block.type === 'tool' && block.toolCallId === id)) {
            return editMessage(state, message.id).blocks.find((block) => block.type === 'tool' && block.toolCallId === id) as ChatToolBlock;
        }
    }
    const message = assistantMessage(state);
    const block = toolBlock(message.blocks.length, id, name);
    message.blocks.push(block);
    return block;
}

function snapshotBlocks(content: ChatWireMessage['content'], previous: ChatBlock[], status: ChatBlockStatus): ChatBlock[] {
    const parts: ChatContent[] = typeof content === 'string' ? [{ type: 'text', text: content }] : content;
    return parts.flatMap((part, index): ChatBlock[] => {
        if (part.type === 'text' || part.type === 'thinking') {
            return [{ type: part.type, index, text: (part.type === 'text' ? part.text : part.thinking) ?? '', status }];
        }
        if (part.type === 'toolCall' && part.id) {
            const existing = previous.find((block) => block.type === 'tool' && block.toolCallId === part.id) as ChatToolBlock | undefined;
            return [
                {
                    ...(existing ?? toolBlock(index, part.id)),
                    index,
                    name: part.name ?? existing?.name ?? '',
                    arguments: part.arguments,
                    argumentsText: part.arguments === undefined ? (existing?.argumentsText ?? '') : JSON.stringify(part.arguments, null, 2),
                },
            ];
        }
        return [];
    });
}

/** Close live rows as well as the run; completed tool executions keep their result. */
export function finishChatState(
    state: ChatState,
    status: 'complete' | 'cancelled' | 'error',
    error?: string,
    now: () => number = Date.now,
): ChatState {
    const finalStatus =
        state.status === 'error' || state.status === 'cancelled' ? state.status : status === 'complete' && state.error ? 'error' : status;
    return {
        ...state,
        status: finalStatus,
        error: error ?? state.error,
        activeMessageId: undefined,
        activity: undefined,
        runs: state.runs.map((run, index) =>
            index === state.runs.length - 1 && run.endedAt === undefined ? { ...run, endedAt: now(), status: finalStatus } : run,
        ),
        messages: state.messages.map((message) => ({
            ...message,
            status: message.status === 'streaming' ? finalStatus : message.status,
            blocks: message.blocks.map((block) =>
                block.type === 'tool'
                    ? block.status === 'pending' || block.status === 'running'
                        ? { ...block, status: finalStatus === 'complete' ? 'cancelled' : finalStatus }
                        : block
                    : block.status === 'streaming'
                      ? { ...block, status: finalStatus }
                      : block,
            ),
        })),
    };
}

/** Immutable reduction for agent task events. No transport or React dependencies. */
export function reduceChatEvent(previous: ChatState, event: ChatEvent, now: () => number = Date.now): ChatState {
    const state = reduceContentEvent(previous, event, now);
    if (state === previous) return previous;
    return { ...state, activity: nextActivity(state, event) };
}

function reduceContentEvent(previous: ChatState, event: ChatEvent, now: () => number): ChatState {
    const state: ChatState = { ...previous, messages: [...previous.messages] };
    switch (event.type) {
        case 'agent_start':
            return { ...startRun(state, now), status: 'running', error: undefined, activeMessageId: undefined };
        case 'turn_start':
            return { ...startRun(state, now), status: 'running', error: undefined, turn: state.turn + 1, activeMessageId: undefined };
        case 'message_start':
        case 'message_end': {
            const wire = event.message;
            if (!wire) return previous;
            const ended = event.type === 'message_end';
            if (wire.role === 'toolResult') {
                if (!wire.toolCallId) return previous;
                const tool = findTool(state, wire.toolCallId, wire.toolName);
                if (wire.content !== undefined) {
                    tool.output = resultText({
                        content: typeof wire.content === 'string' ? [{ type: 'text', text: wire.content }] : wire.content,
                    });
                }
                tool.name = wire.toolName ?? tool.name;
                tool.durationMs = wire.durationMs ?? tool.durationMs;
                if (ended) completeTool(state, tool, wire.isError);
                return state;
            }
            const key = wireId(wire);
            const active = state.messages.find((message) => message.id === state.activeMessageId && message.role === wire.role);
            const existing =
                (key && state.messages.slice(state.runStart).find((message) => message.wireId === key)) ||
                (active && (!key || (ended && !active.wireId && active.status === 'streaming')) ? active : undefined);
            const message = existing ? editMessage(state, existing.id) : newMessage(state, wire.role, key);
            const status =
                wire.stopReason === 'error' ? 'error' : wire.stopReason === 'aborted' ? 'cancelled' : ended ? 'complete' : 'streaming';
            message.status = status;
            message.wireId ??= key;
            message.error = wire.errorMessage;
            if (wire.content !== undefined) message.blocks = snapshotBlocks(wire.content, message.blocks, status);
            else for (const block of message.blocks) if (block.type !== 'tool') block.status = status;
            state.activeMessageId = message.id;
            if (status === 'error') state.error = wire.errorMessage ?? 'Assistant message failed';
            return state;
        }
        case 'message_update': {
            const update = event.assistantMessageEvent;
            if (!update || update.contentIndex === undefined || !/^(thinking|text|toolcall)_(start|delta|end)$/.test(update.type))
                return previous;
            const message = assistantMessage(state);
            const index = update.contentIndex;
            if (update.type.startsWith('toolcall_')) {
                let block = message.blocks.find((block) => block.index === index && block.type === 'tool') as ChatToolBlock | undefined;
                if (!block) {
                    block = toolBlock(index, update.toolCall?.id ?? update.id ?? `${message.id}:${index}`, update.toolName);
                    message.blocks.push(block);
                }
                block.toolCallId = update.toolCall?.id ?? update.id ?? block.toolCallId;
                block.name = update.toolCall?.name ?? update.toolName ?? block.name;
                if (update.type === 'toolcall_delta') block.argumentsText += update.delta ?? '';
                if (update.toolCall) {
                    block.arguments = update.toolCall.arguments;
                    block.argumentsText = JSON.stringify(update.toolCall.arguments ?? {}, null, 2);
                }
            } else {
                const type = update.type.startsWith('thinking_') ? 'thinking' : 'text';
                let block = message.blocks.find((block) => block.index === index && block.type === type);
                if (!block || block.type === 'tool') {
                    block = { type, index, text: '', status: 'streaming' };
                    message.blocks.push(block);
                }
                // Each delta belongs to this assistant message and contentIndex.
                // Starts may carry redacted thinking; ends only mark completion.
                if (!update.type.endsWith('_end')) block.text += update.delta ?? '';
                if (update.type.endsWith('_end')) block.status = 'complete';
            }
            message.blocks.sort((a, b) => a.index - b.index);
            return state;
        }
        case 'tool_execution_start':
        case 'tool_execution_update':
        case 'tool_execution_end': {
            if (!event.toolCallId) return previous;
            const tool = findTool(state, event.toolCallId, event.toolName);
            tool.name = event.toolName ?? tool.name;
            if (event.args !== undefined) {
                tool.arguments = event.args;
                tool.argumentsText = JSON.stringify(event.args, null, 2);
            }
            const result = event.type === 'tool_execution_end' ? event.result : event.partialResult;
            if (result) tool.output = resultText(result);
            tool.durationMs = event.durationMs ?? tool.durationMs;
            if (event.type === 'tool_execution_end') completeTool(state, tool, event.isError);
            else tool.status = 'running';
            return state;
        }
        case 'turn_end':
            return { ...state, activeMessageId: undefined };
        case 'agent_end':
            return event.willRetry ? state : previous; // Only settled/done closes the agent.
        case 'agent_settled':
        case 'done':
            return finishChatState(state, event.aborted ? 'cancelled' : state.error ? 'error' : 'complete', undefined, now);
        default:
            return previous;
    }
}
