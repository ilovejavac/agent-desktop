import { describe, expect, test } from 'bun:test';
import { createChatState, reduceChatEvent } from '../src/features/chat/model/events.ts';
import type { ChatEvent, ChatState, ChatToolBlock } from '../src/features/chat/model/types.ts';

function replay(events: ChatEvent[]): ChatState {
    return events.reduce((state, event) => reduceChatEvent(state, event), createChatState());
}
const update = (assistantMessageEvent: NonNullable<ChatEvent['assistantMessageEvent']>): ChatEvent => ({
    type: 'message_update',
    assistantMessageEvent,
});
const assistant = (timestamp: number, content: NonNullable<ChatEvent['message']>['content'] = []) => ({
    role: 'assistant' as const,
    timestamp,
    content,
});

describe('chat event aggregation', () => {
    test.each(['text', 'thinking'] as const)('%s deltas append in order without mutating earlier state', (type) => {
        const before = replay([
            { type: 'turn_start' },
            { type: 'message_start', message: assistant(1) },
            update({ type: `${type}_delta`, contentIndex: 0, delta: '我' }),
        ]);
        const event = update({ type: `${type}_delta`, contentIndex: 0, delta: '先看' });
        const after = reduceChatEvent(before, event);
        expect(after.messages[0].blocks[0]).toMatchObject({ type, text: '我先看', status: 'streaming' });
        expect(before.messages[0].blocks[0]).toMatchObject({ text: '我' });
        const next = reduceChatEvent(after, update({ type: `${type}_delta`, contentIndex: 0, delta: '目录' }));
        expect(next.messages[0].blocks[0]).toMatchObject({ text: '我先看目录' });
    });

    test.each(['text', 'thinking'] as const)('%s accumulation stays separate across blocks and messages', (type) => {
        const state = replay([
            { type: 'turn_start' },
            { type: 'message_start', message: assistant(1) },
            update({ type: `${type}_delta`, contentIndex: 0, delta: '第一块' }),
            update({ type: `${type}_delta`, contentIndex: 1, delta: '第二块' }),
            update({ type: `${type}_delta`, contentIndex: 0, delta: '继续' }),
            { type: 'turn_end' },
            { type: 'turn_start' },
            { type: 'message_start', message: assistant(2) },
            update({ type: `${type}_delta`, contentIndex: 0, delta: '新消息' }),
        ]);
        expect(state.messages[0].blocks).toMatchObject([
            { type, text: '第一块继续' },
            { type, text: '第二块' },
        ]);
        expect(state.messages[1].blocks).toMatchObject([{ type, text: '新消息' }]);
    });

    test.each(['text', 'thinking'] as const)('%s boundaries retain accumulated deltas and empty deltas append nothing', (type) => {
        const state = replay([
            { type: 'turn_start' },
            update({ type: `${type}_start`, contentIndex: 0 }),
            update({ type: `${type}_delta`, contentIndex: 0, delta: '已有内容' }),
            update({ type: `${type}_delta`, contentIndex: 0, delta: '' }),
            update({ type: `${type}_end`, contentIndex: 0 }),
        ]);
        expect(state.messages[0].blocks[0]).toMatchObject({ type, text: '已有内容', status: 'complete' });
    });

    test('redacted thinking supplied at start is appended once and retained at end', () => {
        const state = replay([
            { type: 'turn_start' },
            update({ type: 'thinking_start', contentIndex: 0, delta: '已隐藏的思考' }),
            update({ type: 'thinking_end', contentIndex: 0 }),
        ]);
        expect(state.messages[0].blocks[0]).toMatchObject({ type: 'thinking', text: '已隐藏的思考', status: 'complete' });
    });

    test('records each run elapsed time once across duplicate start and terminal events', () => {
        let now = 1_000;
        const clock = () => now;
        let state = reduceChatEvent(createChatState(), { type: 'agent_start' }, clock);
        now = 2_000;
        state = reduceChatEvent(state, { type: 'agent_start' }, clock);
        state = reduceChatEvent(state, { type: 'turn_start' }, clock);
        state = reduceChatEvent(state, { type: 'message_end', message: assistant(1, '第一轮') }, clock);
        state = reduceChatEvent(state, { type: 'agent_end', willRetry: true }, clock);
        expect(state.runs[0].endedAt).toBeUndefined();
        now = 124_000;
        state = reduceChatEvent(state, { type: 'agent_settled', aborted: false }, clock);
        now = 125_000;
        state = reduceChatEvent(state, { type: 'done' }, clock);
        expect(state.runs).toEqual([{ startMessage: 0, startedAt: 1_000, endedAt: 124_000, status: 'complete' }]);
        const previous = state;
        state = reduceChatEvent(state, { type: 'agent_start' }, clock);
        expect(state.runs[1]).toEqual({ startMessage: 1, startedAt: 125_000, status: 'running' });
        expect(previous.runs).toHaveLength(1);
        expect(state.runs[0]).toEqual(previous.runs[0]);
    });
    test('responseId may first appear at message_end without duplicating the live message', () => {
        const state = replay([
            { type: 'agent_start' },
            { type: 'turn_start' },
            { type: 'message_start', message: assistant(1) },
            update({ type: 'text_delta', contentIndex: 0, delta: 'live' }),
            { type: 'message_end', message: { ...assistant(1, [{ type: 'text', text: 'final' }]), responseId: 'late-response-id' } },
        ]);
        expect(state.messages).toHaveLength(1);
        expect(state.messages[0].blocks[0]).toMatchObject({ text: 'final', status: 'complete' });
    });
    test('start/end events define blocks without a fixed thinking/tool/text cycle', () => {
        const before = replay([
            { type: 'agent_start' },
            { type: 'turn_start' },
            { type: 'message_start', message: assistant(1) },
            update({ type: 'text_start', contentIndex: 0 }),
            update({ type: 'text_delta', contentIndex: 0, delta: '先说明。' }),
            update({ type: 'text_end', contentIndex: 0 }),
            update({ type: 'thinking_start', contentIndex: 1 }),
            update({ type: 'thinking_delta', contentIndex: 1, delta: '再思考' }),
            update({ type: 'thinking_end', contentIndex: 1 }),
            update({ type: 'text_start', contentIndex: 2 }),
            update({ type: 'text_delta', contentIndex: 2, delta: '继续正文' }),
        ]);
        expect(before.messages[0].blocks.map((block) => [block.type, block.status])).toEqual([
            ['text', 'complete'],
            ['thinking', 'complete'],
            ['text', 'streaming'],
        ]);
        expect(before.status).toBe('running');
        const after = reduceChatEvent(before, update({ type: 'text_end', contentIndex: 2 }));
        expect(after.messages[0].blocks[2]).toMatchObject({ text: '继续正文', status: 'complete' });
        expect(after.status).toBe('running');
    });
    test('keeps successive assistant turns and content indexes in protocol order', () => {
        const state = replay([
            { type: 'agent_start' },
            { type: 'turn_start' },
            { type: 'message_start', message: { role: 'user', timestamp: 1, content: [{ type: 'text', text: '问题' }] } },
            { type: 'message_end', message: { role: 'user', timestamp: 1, content: [{ type: 'text', text: '问题' }] } },
            { type: 'message_start', message: assistant(2) },
            update({ type: 'thinking_start', contentIndex: 0 }),
            update({ type: 'thinking_delta', contentIndex: 0, delta: '先' }),
            update({ type: 'thinking_delta', contentIndex: 0, delta: '检查。' }),
            update({ type: 'thinking_end', contentIndex: 0 }),
            update({ type: 'toolcall_start', contentIndex: 1, id: 'call-1', toolName: 'bash' }),
            update({
                type: 'toolcall_end',
                contentIndex: 1,
                toolCall: { type: 'toolCall', id: 'call-1', name: 'bash', arguments: { command: 'pwd' } },
            }),
            {
                type: 'message_end',
                message: assistant(2, [
                    { type: 'thinking', thinking: '先检查。' },
                    { type: 'toolCall', id: 'call-1', name: 'bash', arguments: { command: 'pwd' } },
                ]),
            },
            { type: 'tool_execution_end', toolCallId: 'call-1', result: { content: [{ type: 'text', text: '/tmp' }] }, isError: false },
            { type: 'turn_end', stopReason: 'toolUse' },
            { type: 'turn_start' },
            { type: 'message_start', message: assistant(3) },
            update({ type: 'text_delta', contentIndex: 1, delta: '答案' }),
            update({ type: 'thinking_delta', contentIndex: 0, delta: '已确认' }),
            update({ type: 'thinking_end', contentIndex: 0 }),
            {
                type: 'message_end',
                message: assistant(3, [
                    { type: 'thinking', thinking: '已确认' },
                    { type: 'text', text: '答案' },
                ]),
            },
            { type: 'turn_end', stopReason: 'stop' },
            { type: 'agent_end', willRetry: false },
            { type: 'agent_settled', aborted: false },
            { type: 'done' },
        ]);
        expect(state.messages.map((m) => [m.role, m.turn])).toEqual([
            ['user', 1],
            ['assistant', 1],
            ['assistant', 2],
        ]);
        expect(state.messages.map((m) => m.blocks.map((b) => b.type))).toEqual([['text'], ['thinking', 'tool'], ['thinking', 'text']]);
        expect(state.messages[1].blocks[0]).toMatchObject({ text: '先检查。', status: 'complete' });
        expect(state.messages[2].blocks[1]).toMatchObject({ text: '答案', status: 'complete' });
        expect(state.status).toBe('complete');
    });

    test('tool snapshots replace output and toolResult messages update the same call', () => {
        const result = { content: [{ type: 'text' as const, text: 'a\nb\n' }] };
        const state = replay([
            { type: 'turn_start' },
            { type: 'message_start', message: assistant(1) },
            update({ type: 'toolcall_start', contentIndex: 0, id: 'call-1', toolName: 'bash' }),
            update({ type: 'toolcall_delta', contentIndex: 0, delta: '{"command":' }),
            update({ type: 'toolcall_delta', contentIndex: 0, delta: '"pwd"}' }),
            {
                type: 'message_end',
                message: assistant(1, [{ type: 'toolCall', id: 'call-1', name: 'bash', arguments: { command: 'pwd' } }]),
            },
            { type: 'tool_execution_start', toolCallId: 'call-1', toolName: 'bash', args: { command: 'pwd' } },
            { type: 'tool_execution_update', toolCallId: 'call-1', partialResult: { content: [{ type: 'text', text: 'a\n' }] } },
            { type: 'tool_execution_update', toolCallId: 'call-1', partialResult: result },
            { type: 'tool_execution_end', toolCallId: 'call-1', result, isError: true, durationMs: 42 },
            { type: 'message_start', message: { role: 'toolResult', toolCallId: 'call-1', ...result, isError: true } },
            { type: 'message_end', message: { role: 'toolResult', toolCallId: 'call-1', ...result, isError: true } },
            // A repeated assistant snapshot must not reset the execution result.
            {
                type: 'message_end',
                message: assistant(1, [{ type: 'toolCall', id: 'call-1', name: 'bash', arguments: { command: 'pwd' } }]),
            },
        ]);
        expect(state.messages).toHaveLength(1);
        expect(state.messages[0].blocks).toHaveLength(1);
        expect(state.messages[0].blocks[0]).toMatchObject({
            type: 'tool',
            output: 'a\nb\n',
            status: 'error',
            durationMs: 42,
            arguments: { command: 'pwd' },
        });
    });

    test('message_end is authoritative without mutating earlier state', () => {
        const before = replay([
            { type: 'turn_start' },
            { type: 'message_start', message: assistant(1) },
            update({ type: 'text_delta', contentIndex: 0, delta: 'partial' }),
        ]);
        const after = reduceChatEvent(before, { type: 'message_end', message: assistant(1, [{ type: 'text', text: 'final' }]) });
        expect(before.messages[0].blocks[0]).toMatchObject({ text: 'partial', status: 'streaming' });
        expect(after.messages[0].blocks[0]).toMatchObject({ text: 'final', status: 'complete' });
    });

    test('message/turn/agent end do not prematurely settle a retry or multi-turn run', () => {
        const state = replay([
            { type: 'agent_start' },
            { type: 'turn_start' },
            { type: 'message_start', message: assistant(1) },
            { type: 'message_end', message: assistant(1) },
            { type: 'turn_end', stopReason: 'toolUse' },
            { type: 'agent_end', willRetry: true },
        ]);
        expect(state.status).toBe('running');
        expect(reduceChatEvent(state, { type: 'agent_settled', aborted: true }).status).toBe('cancelled');
    });

    test('settling a run closes unfinished blocks and preserves an assistant error', () => {
        const state = replay([
            { type: 'turn_start' },
            { type: 'message_start', message: assistant(1) },
            update({ type: 'thinking_delta', contentIndex: 0, delta: 'partial' }),
            {
                type: 'message_end',
                message: {
                    ...assistant(1, [{ type: 'thinking', thinking: 'partial' }]),
                    stopReason: 'error',
                    errorMessage: 'upstream failed',
                },
            },
            { type: 'agent_settled', aborted: false },
            { type: 'done' },
        ]);
        expect(state.status).toBe('error');
        expect(state.error).toBe('upstream failed');
        expect(state.messages[0].blocks[0].status).toBe('error');
    });

    test('missing tool start is recovered by ID without swallowing the following assistant', () => {
        const state = replay([
            { type: 'turn_start' },
            {
                type: 'message_end',
                message: { role: 'toolResult', toolCallId: 'orphan', toolName: 'read', content: [{ type: 'text', text: 'file' }] },
            },
            { type: 'turn_start' },
            { type: 'message_end', message: assistant(2, [{ type: 'text', text: 'done' }]) },
        ]);
        expect((state.messages[0].blocks[0] as ChatToolBlock).output).toBe('file');
        expect(state.messages[1].blocks[0]).toMatchObject({ text: 'done' });
    });
});
