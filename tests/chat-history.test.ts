import { expect, test } from 'bun:test';
import { ChatSession } from '../src/features/chat/model/session.ts';
import type { ChatHistoryRun } from '../src/features/chat/model/types.ts';

const history: ChatHistoryRun[] = [
    {
        startedAt: 1000,
        endedAt: 6000,
        status: 'complete',
        user: { role: 'user', content: '历史问题一' },
        turns: [
            {
                messages: [
                    {
                        role: 'assistant',
                        content: [
                            { type: 'thinking', thinking: '历史思考' },
                            { type: 'toolCall', id: 'read-1', name: 'read_file', arguments: { path: 'a.txt' } },
                            { type: 'text', text: '中间说明' },
                        ],
                    },
                    { role: 'toolResult', toolCallId: 'read-1', toolName: 'read_file', content: '历史工具结果', durationMs: 46 },
                ],
            },
            {
                messages: [
                    { role: 'assistant', content: [{ type: 'thinking', thinking: '继续思考' }] },
                    { role: 'assistant', content: '历史最终回答一' },
                ],
            },
        ],
    },
    {
        startedAt: 10000,
        endedAt: 13000,
        status: 'complete',
        user: { role: 'user', content: '历史问题二' },
        turns: [{ messages: [{ role: 'assistant', content: '历史最终回答二' }] }],
    },
];

test('loads multiple exchanges and turns using the existing message and tool aggregation', () => {
    const session = new ChatSession();
    session.loadHistory(history);
    const state = session.getSnapshot();
    expect(state.runs).toEqual([
        { startMessage: 0, startedAt: 1000, endedAt: 6000, status: 'complete' },
        { startMessage: 4, startedAt: 10000, endedAt: 13000, status: 'complete' },
    ]);
    expect(state.messages.map((message) => [message.role, message.turn])).toEqual([
        ['user', 1],
        ['assistant', 1],
        ['assistant', 2],
        ['assistant', 2],
        ['user', 3],
        ['assistant', 3],
    ]);
    expect(state.messages[1].blocks[1]).toMatchObject({ type: 'tool', output: '历史工具结果', status: 'success', durationMs: 46 });
    expect(state.activeMessageId).toBeUndefined();
    expect(state.status).toBe('complete');
});

test('new streams append to history without changing old runs or reusing message IDs', async () => {
    const session = new ChatSession(() => 20000);
    session.loadHistory(history);
    const before = session.getSnapshot();
    await session.run(async (receive) => {
        receive({ type: 'turn_start' });
        receive({ type: 'message_end', message: { role: 'user', content: '新问题' } });
        receive({ type: 'message_start', message: { role: 'assistant', content: [] } });
        receive({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: '新的流输出' } });
        const live = session.getSnapshot();
        expect(live.messages.slice(0, before.messages.length)).toEqual(before.messages);
        expect(live.runs).toHaveLength(3);
        expect(live.messages.at(-1)?.blocks[0]).toMatchObject({ text: '新的流输出', status: 'streaming' });
    });
    const after = session.getSnapshot();
    expect(after.messages.slice(0, before.messages.length)).toEqual(before.messages);
    expect(after.runs.slice(0, 2)).toEqual(before.runs);
    expect(after.runs[2].startMessage).toBe(before.messages.length);
    expect(new Set(after.messages.map((message) => message.id)).size).toBe(after.messages.length);
    expect(after.turn).toBe(4);
});

test('history loading cannot overwrite an existing or currently running session', () => {
    const session = new ChatSession();
    session.loadHistory(history);
    const before = session.getSnapshot();
    expect(() => session.loadHistory(history)).toThrow();
    expect(session.getSnapshot()).toBe(before);
    const running = new ChatSession();
    running.receive({ type: 'agent_start' });
    expect(() => running.loadHistory(history)).toThrow();
});

test('accepts a source-specific adapter without requiring the backend to use the renderer history format', () => {
    const raw = { conversations: [{ question: '外部历史问题', started: 1000, ended: 2000, responses: ['外部回答'] }] };
    const session = new ChatSession();
    session.loadHistory(raw, (data) =>
        data.conversations.map((item) => ({
            startedAt: item.started,
            endedAt: item.ended,
            status: 'complete',
            user: { role: 'user', content: item.question },
            turns: item.responses.map((text) => ({ messages: [{ role: 'assistant', content: text }] })),
        })),
    );
    expect(session.getSnapshot().messages.map((message) => message.blocks[0])).toMatchObject([
        { text: '外部历史问题' },
        { text: '外部回答' },
    ]);
});

test('failed and cancelled historical runs retain partial content and their actual status', () => {
    const session = new ChatSession();
    session.loadHistory([
        { ...history[0], status: 'error', error: '执行失败' },
        { ...history[1], status: 'cancelled' },
    ]);
    expect(session.getSnapshot().runs.map((run) => run.status)).toEqual(['error', 'cancelled']);
    expect(session.getSnapshot().messages[3].error).toBe('执行失败');
    expect(session.getSnapshot().status).toBe('cancelled');
});
