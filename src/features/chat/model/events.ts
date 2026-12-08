import type { JsonValue, MessagePart, Outcome } from '@centlu/agent-core';
import type { ChatRuntimeEvent } from '~/service/chat/chatRuntime.events.ts';
import type { ChatBlock, ChatMessage, ChatRun, ChatState, ChatToolBlock, ChatUsage } from './types.ts';

export function createChatState(): ChatState {
    return { messages: [], runs: [], status: 'idle', turn: 0, unattachedTools: {}, compactions: {} };
}

export function startChatRun(
    state: ChatState,
    runId: string,
    startedAt: number,
    { prompt, resumed }: { prompt?: string; resumed?: boolean } = {},
): ChatState {
    if (state.runs.some(({ id }) => id === runId)) return state;
    const run: ChatRun = { id: runId, status: 'running', startedAt, resumed, turns: [] };
    const messages: ChatMessage[] =
        prompt === undefined
            ? state.messages
            : [
                  ...state.messages,
                  {
                      id: `${runId}:prompt`,
                      runId,
                      role: 'user',
                      turn: 0,
                      status: 'complete',
                      blocks: [{ type: 'text', index: 0, text: prompt, status: 'complete' }],
                  },
              ];
    return { ...state, runs: [...state.runs, run], messages, status: 'running', error: undefined, activity: { phase: 'preparing' } };
}

type FinalStatus = 'complete' | 'error' | 'cancelled';

export function runOutcome(status: Outcome): FinalStatus {
    if (status === 'succeeded') return 'complete';
    if (status === 'cancelled') return 'cancelled';
    return 'error';
}

export function settleChatCompactions(compactions: ChatState['compactions'], runId?: string): ChatState['compactions'] {
    let settled = compactions;
    for (const [id, event] of Object.entries(compactions)) {
        if (event.type !== 'context.compaction.started' || event.missingEnd || (runId !== undefined && event.runId !== runId)) continue;
        if (settled === compactions) settled = { ...compactions };
        settled[id] = { ...event, missingEnd: true };
    }
    return settled;
}

export function finishChatState(
    state: ChatState,
    status: FinalStatus,
    error: string | undefined,
    timestamp: number | undefined,
    runId = state.runs.at(-1)?.id,
): ChatState {
    if (runId && state.runs.find(({ id }) => id === runId)?.endedAt !== undefined) return state;
    const isCurrent = runId === state.runs.at(-1)?.id;
    return {
        ...state,
        ...(isCurrent ? { status, error: status === 'error' ? error : undefined, activity: undefined } : {}),
        runs: state.runs.map((run) => (run.id === runId ? { ...run, endedAt: timestamp, status, paused: undefined } : run)),
        compactions: settleChatCompactions(state.compactions, runId),
        messages: state.messages.map((message) =>
            message.runId !== runId
                ? message
                : {
                      ...message,
                      status: message.status === 'streaming' ? status : message.status,
                      blocks: message.blocks.map((block) => {
                          if (block.type === 'image') return block;
                          if (block.type === 'tool') {
                              return block.status === 'pending' || block.status === 'running'
                                  ? { ...block, status: status === 'error' ? 'error' : 'cancelled' }
                                  : block;
                          }
                          return block.status === 'streaming' ? { ...block, status } : block;
                      }),
                  },
        ),
    };
}

function ensureTurn(state: ChatState, run: ChatRun, turnId?: string) {
    if (!turnId) return;
    const known = run.turns.find(({ id }) => id === turnId);
    if (known) return known;
    const turn = { id: turnId, index: ++state.turn };
    run.turns.push(turn);
    return turn;
}

function editMessage(
    state: ChatState,
    runId: string,
    messageId: string,
    role: ChatMessage['role'],
    turn: number,
    seq: number,
    timestamp: number,
): ChatMessage {
    const index = state.messages.findIndex(
        (message) =>
            message.runId === runId &&
            (message.wireId === messageId || (role === 'user' && message.id === `${runId}:prompt` && !message.wireId)),
    );
    if (index >= 0) {
        const message = state.messages[index];
        return (state.messages[index] = {
            ...message,
            wireId: messageId,
            seq: Math.min(message.seq ?? seq, seq),
            timestamp: message.timestamp ?? timestamp,
            turn: turn || message.turn,
            blocks: [...message.blocks],
        });
    }
    const message: ChatMessage = {
        id: JSON.stringify([runId, messageId]),
        runId,
        wireId: messageId,
        seq,
        timestamp,
        role,
        turn,
        blocks: [],
        status: 'streaming',
    };
    state.messages.push(message);
    return message;
}

function newTool(toolCallId: string): ChatToolBlock {
    return { type: 'tool', index: Number.MAX_SAFE_INTEGER, toolCallId, name: '', argumentsText: '', output: '', status: 'pending' };
}

function editTool(state: ChatState, runId: string, toolCallId: string, message?: ChatMessage): ChatToolBlock {
    const key = JSON.stringify([runId, toolCallId]);
    const owner =
        message ??
        state.messages.find(
            (item) => item.runId === runId && item.blocks.some((block) => block.type === 'tool' && block.toolCallId === toolCallId),
        );
    const attached = owner?.blocks.find((block): block is ChatToolBlock => block.type === 'tool' && block.toolCallId === toolCallId);
    const tool = { ...(attached ?? state.unattachedTools[key] ?? newTool(toolCallId)) };
    if (owner) {
        const blocks = [...owner.blocks];
        if (attached) blocks[blocks.indexOf(attached)] = tool;
        else blocks.push(tool);
        if (message) message.blocks = blocks;
        else state.messages[state.messages.indexOf(owner)] = { ...owner, blocks };
        delete state.unattachedTools[key];
    } else {
        state.unattachedTools[key] = tool;
    }
    return tool;
}

function runningTool(state: ChatState, runId: string): ChatToolBlock | undefined {
    for (const message of state.messages) {
        if (message.runId !== runId) continue;
        const tool = message.blocks.find((block): block is ChatToolBlock => block.type === 'tool' && block.status === 'running');
        if (tool) return tool;
    }
    return Object.entries(state.unattachedTools).find(
        ([key, tool]) => key.startsWith(`${JSON.stringify([runId]).slice(0, -1)},`) && tool.status === 'running',
    )?.[1];
}

function resultText(value: JsonValue): string {
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        let hasImage = false;
        if (Array.isArray(value.content)) {
            const text: string[] = [];
            for (const part of value.content) {
                if (!part || typeof part !== 'object' || Array.isArray(part)) continue;
                if (part.type === 'text' && typeof part.text === 'string') text.push(part.text);
                if (part.type === 'image') hasImage = true;
            }
            const output = text.join('');
            if (output) return output;
        }
        const structured = value.structuredContent;
        if (structured && typeof structured === 'object' && !Array.isArray(structured) && typeof structured.output === 'string')
            return structured.output;
        if (hasImage) return '';
    }
    return JSON.stringify(value, null, 2);
}

function sortBlocks(blocks: ChatBlock[]): ChatBlock[] {
    return blocks.sort((left, right) => left.index - right.index);
}

function replaceContent(state: ChatState, message: ChatMessage, content: MessagePart[]): void {
    const tools = new Set<string>();
    const blocks = content.map((part): ChatBlock => {
        if (part.kind === 'tool_call') {
            tools.add(part.toolCallId);
            return { ...editTool(state, message.runId, part.toolCallId, message), index: part.partIndex };
        }
        if (part.kind === 'image') return { type: 'image', index: part.partIndex, data: part.data, mimeType: part.mimeType };
        return { type: part.kind === 'text' ? 'text' : 'thinking', index: part.partIndex, text: part.text, status: 'complete' };
    });
    message.blocks = sortBlocks([...blocks, ...message.blocks.filter((block) => block.type === 'tool' && !tools.has(block.toolCallId))]);
    message.hasFullContent = true;
}

function updateContextUsage(state: ChatState, usage: ChatUsage | undefined, { timestamp, seq }: ChatRuntimeEvent): void {
    if (!usage) return;
    const tokens = usage.contextTokens ?? usage.totalTokens;
    if (!Number.isFinite(tokens) || tokens < 0 || (tokens === 0 && usage.contextTokens === undefined)) return;
    const current = state.contextUsage;
    if (current && (timestamp < current.timestamp || (timestamp === current.timestamp && seq <= current.seq))) return;
    state.contextUsage = { usage, timestamp, seq };
}

export function reduceChatEvent(previous: ChatState, event: ChatRuntimeEvent): ChatState {
    if (event.type === 'context.compaction.started' || event.type === 'context.compaction.ended') {
        const id = event.payload.compactionId;
        const existing = Object.hasOwn(previous.compactions, id) ? previous.compactions[id] : undefined;
        if (existing && (event.type === 'context.compaction.started' || existing.type === 'context.compaction.ended')) return previous;
        const compaction =
            event.type === 'context.compaction.ended' && existing?.type === 'context.compaction.started'
                ? {
                      ...event,
                      runId: event.runId ?? existing.runId,
                      startedSeq: existing.seq,
                      payload: { ...event.payload, strategy: event.payload.strategy ?? existing.payload.strategy },
                  }
                : event;
        const state = { ...previous, compactions: { ...previous.compactions, [id]: compaction } };
        if (event.type === 'context.compaction.ended' && event.payload.status === 'succeeded') {
            updateContextUsage(state, event.payload.usage, event);
        }
        return state;
    }
    if (event.type === 'run.started') return startChatRun(previous, event.runId, event.timestamp, { resumed: event.resumed });
    const existing = previous.runs.find(({ id }) => id === event.runId);
    if (!existing) return previous;
    if (event.type === 'run.ended') {
        return finishChatState(previous, runOutcome(event.payload.status), event.payload.error?.message, event.timestamp, event.runId);
    }

    const run = { ...existing, turns: [...existing.turns] };
    const state = {
        ...previous,
        runs: previous.runs.map((item) => (item === existing ? run : item)),
        messages: [...previous.messages],
        unattachedTools: { ...previous.unattachedTools },
    };
    const turnId = event.type === 'turn.started' || event.type === 'turn.ended' ? event.payload.turnId : event.turnId;
    const turn = ensureTurn(state, run, turnId);
    const phase = (activity: ChatState['activity']) => {
        if (!run.paused && run.status === 'running' && state.runs.at(-1) === run && (!turn || turn === run.turns.at(-1)))
            state.activity = activity;
    };

    switch (event.type) {
        case 'run.paused':
            phase({ phase: event.payload.awaiting ? 'awaiting' : 'paused' });
            run.paused = true;
            break;
        case 'run.resumed':
            run.paused = undefined;
            phase({ phase: 'preparing' });
            break;
        case 'turn.started':
            phase({ phase: run.turns.length === 1 ? 'preparing' : 'preparing-answer' });
            break;
        case 'turn.ended':
            run.turns = run.turns.map((item) => (item.id === event.payload.turnId ? { ...item, status: event.payload.status } : item));
            break;
        case 'message.started':
        case 'message.ended': {
            const { messageId, role } = event.payload;
            const message = editMessage(state, run.id, messageId, role, turn?.index ?? 0, event.seq, event.timestamp);
            if (event.type === 'message.ended') {
                if (event.payload.role === 'user' && event.payload.originalText !== undefined) {
                    message.originalText = event.payload.originalText;
                }
                if (role === 'assistant' && event.payload.usage) {
                    message.usage = event.payload.usage;
                    updateContextUsage(state, event.payload.usage, event);
                }
                if ('content' in event.payload && Array.isArray(event.payload.content))
                    replaceContent(state, message, event.payload.content);
                message.status = 'complete';
                message.blocks = message.blocks.map((block) =>
                    block.type === 'text' || block.type === 'thinking' ? { ...block, status: 'complete' } : block,
                );
                if (role === 'assistant') {
                    const running = runningTool(state, run.id);
                    if (running) phase({ phase: 'tool', toolName: running.name });
                    else if (message.blocks.some((block) => block.type === 'tool' && block.status === 'pending'))
                        phase({ phase: 'tool-pending' });
                    else phase({ phase: 'finishing' });
                }
            }
            break;
        }
        case 'message.delta': {
            const { messageId, partIndex, kind, delta } = event.payload;
            const message = editMessage(state, run.id, messageId, 'assistant', turn?.index ?? 0, event.seq, event.timestamp);
            if (message.hasFullContent || run.status !== 'running') return previous;
            const type = kind === 'text' ? 'text' : 'thinking';
            const index = message.blocks.findIndex((block) => block.index === partIndex && block.type === type);
            const block = message.blocks[index];
            const text = block && (block.type === 'text' || block.type === 'thinking') ? block.text : '';
            if (index >= 0) message.blocks[index] = { type, index: partIndex, text: text + delta, status: 'streaming' };
            else message.blocks.push({ type, index: partIndex, text: delta, status: 'streaming' });
            sortBlocks(message.blocks);
            phase({ phase: type === 'text' ? 'answering' : 'thinking' });
            break;
        }
        case 'tool.call.ready': {
            const { toolCallId, messageId, toolName, args } = event.payload;
            const message = editMessage(state, run.id, messageId, 'assistant', turn?.index ?? 0, event.seq, event.timestamp);
            const tool = editTool(state, run.id, toolCallId, message);
            tool.seq = Math.min(tool.seq ?? event.seq, event.seq);
            tool.name = toolName;
            if (args !== undefined) {
                tool.arguments = args;
                tool.argumentsText = JSON.stringify(args, null, 2);
            }
            if (tool.status === 'pending') phase({ phase: 'tool-pending' });
            break;
        }
        case 'tool.execution.started':
        case 'tool.execution.updated':
        case 'tool.execution.ended': {
            const tool = editTool(state, run.id, event.payload.toolCallId);
            tool.seq = Math.min(tool.seq ?? event.seq, event.seq);
            if (event.type === 'tool.execution.started') {
                tool.name = event.payload.toolName;
                tool.status = 'running';
            } else if (event.type === 'tool.execution.updated') {
                tool.output = resultText(event.payload.snapshot);
                if (tool.status === 'pending') tool.status = 'running';
            } else {
                const { status, result, error } = event.payload;
                tool.status = status === 'succeeded' ? 'success' : status === 'cancelled' ? 'cancelled' : 'error';
                if (error || result !== undefined)
                    tool.output = [result === undefined ? '' : resultText(result), error?.message].filter(Boolean).join('\n');
                if (tool.completionOrder === undefined)
                    tool.completionOrder = state.toolCompletionSequence = (state.toolCompletionSequence ?? 0) + 1;
            }
            const running = event.type === 'tool.execution.ended' ? runningTool(state, run.id) : tool;
            phase(running ? { phase: 'tool', toolName: running.name } : { phase: 'preparing-answer' });
            break;
        }
        case 'retry.started':
            phase({ ...event.payload, phase: 'retrying', error: event.payload.error.message });
            break;
        case 'retry.ended':
            phase({ phase: 'preparing' });
            break;
    }
    return state;
}
