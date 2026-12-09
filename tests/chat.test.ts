import { expect, test } from 'bun:test';
import type { AgentEvent, AgentEventDelivery } from '@centlu/agent-core';
import { createChatState, reduceChatEvent } from '../src/features/chat/model/events.ts';
import { createHistoryState } from '../src/features/chat/model/history.ts';
import { ChatSession } from '../src/features/chat/model/session.ts';
import { chatInput, createChatOptions } from '../service/chat/chat-options.ts';
import { chatFixtureProfile, eventFactory, textPart } from './chat-fixture.ts';

test('chat options forward explicit capabilities and omit inferred ones', () => {
    const explicit = createChatOptions({ ...chatFixtureProfile, input: ['text'], reasoning: false });
    expect(explicit.setting).toMatchObject({ model: 'fixture-model', input: ['text'], reasoning: false });

    const inferred = createChatOptions(chatFixtureProfile);
    expect(inferred.setting).not.toHaveProperty('input');
    expect(inferred.setting).not.toHaveProperty('reasoning');
});

test('interleaved turns append deltas and results by message and tool ID', () => {
    const event = eventFactory();
    const runId = 'run';
    const events: AgentEventDelivery[] = [
        event({ type: 'run.started', runId, payload: null }),
        event({ type: 'turn.started', runId, payload: { turnId: 'first' } }, 'first'),
        event({ type: 'message.started', runId, payload: { messageId: 'summary', role: 'assistant' } }, 'first'),
        event(
            { type: 'message.delta', runId, payload: { messageId: 'summary', partIndex: 0, kind: 'thinking_summary', delta: '先检查' } },
            'first',
        ),
        event(
            {
                type: 'tool.call.ready',
                runId,
                payload: { toolCallId: 'read', messageId: 'summary', toolName: 'read', args: { path: 'package.json' } },
            },
            'first',
        ),
        event({ type: 'tool.execution.started', runId, payload: { toolCallId: 'read', toolName: 'read' } }, 'first'),
        event({ type: 'tool.execution.updated', runId, payload: { toolCallId: 'read', snapshot: 'old progress' } }, 'first'),
        event({ type: 'tool.execution.updated', runId, payload: { toolCallId: 'read', snapshot: 'new progress' } }, 'first'),
        event(
            {
                type: 'tool.execution.ended',
                runId,
                payload: { toolCallId: 'read', status: 'succeeded', result: { content: [{ type: 'text', text: 'Bun' }] } },
            },
            'first',
        ),
        event({ type: 'turn.started', runId, payload: { turnId: 'second' } }, 'second'),
        event({ type: 'message.started', runId, payload: { messageId: 'answer', role: 'assistant' } }, 'second'),
        event(
            {
                type: 'message.delta',
                runId,
                payload: { messageId: 'summary', partIndex: 0, kind: 'thinking_summary', delta: '。确认运行时。' },
            },
            'first',
        ),
        event({ type: 'turn.ended', runId, payload: { turnId: 'first', status: 'succeeded' } }, 'first'),
        event(
            { type: 'message.delta', runId, payload: { messageId: 'answer', partIndex: 0, kind: 'text', delta: '项目使用 Bun。' } },
            'second',
        ),
    ];
    const active = events.reduce(reduceChatEvent, createChatState());
    expect(active.status).toBe('running');
    expect(active.runs[0].turns).toEqual([
        { id: 'first', index: 1, status: 'succeeded' },
        { id: 'second', index: 2 },
    ]);
    expect(active.messages).toMatchObject([
        {
            turn: 1,
            blocks: [
                { type: 'thinking', text: '先检查。确认运行时。' },
                { type: 'tool', name: 'read', status: 'success', toolCallId: 'read', output: 'Bun' },
            ],
        },
        { turn: 2, blocks: [{ type: 'text', text: '项目使用 Bun。' }] },
    ]);
    expect(events.slice(0, 8).reduce(reduceChatEvent, createChatState()).messages[0].blocks[1]).toMatchObject({ output: 'new progress' });
    const ended = reduceChatEvent(active, event({ type: 'run.ended', runId, payload: { status: 'succeeded' } }));
    expect(ended.status).toBe('complete');
    expect(active.messages[1].status).toBe('streaming');
});

test('history replaces partial content and prevents late deltas from appending', () => {
    const event = eventFactory();
    const runId = 'run';
    const chat = new ChatSession();
    const start = event({ type: 'run.started', runId, payload: null });
    const message = { messageId: 'message', role: 'assistant' as const };
    const full = event({
        type: 'message.ended',
        runId,
        payload: { ...message, content: [{ kind: 'image', partIndex: 2, mimeType: 'image/png', data: 'AAAA' }, textPart('完整内容')] },
    });
    chat.receive(start);
    chat.receive(event({ type: 'message.delta', runId, payload: { messageId: 'message', kind: 'text', partIndex: 0, delta: '完整' } }));
    chat.receive({ ...full, type: 'message.ended', runId, payload: message });
    expect(chat.getSnapshot().messages[0].blocks[0]).toMatchObject({ text: '完整', status: 'complete' });
    chat.receive(full);
    chat.receive(event({ type: 'message.delta', runId, payload: { messageId: 'message', kind: 'text', partIndex: 0, delta: '内容' } }));
    expect(chat.getSnapshot().messages[0].blocks).toEqual([
        { type: 'text', text: '完整内容', index: 0, status: 'complete' },
        { type: 'image', data: 'AAAA', index: 2, mimeType: 'image/png' },
    ]);
    const restored = createHistoryState([start, full, full]);
    expect(restored.status).toBe('cancelled');
    expect(restored.messages).toHaveLength(1);
    expect(restored.messages[0].blocks).toEqual(chat.getSnapshot().messages[0].blocks);
});

test('the latest valid context usage wins across live events, history and content refreshes', () => {
    const event = eventFactory();
    const runId = 'run';
    const chat = new ChatSession();
    const start = event({ type: 'run.started', runId, payload: null });
    const usage = {
        input: 8797,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 8797,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    };
    const message = { messageId: 'answer', role: 'assistant' as const };
    const answer = event({ type: 'message.ended', runId, payload: { ...message, usage } }, undefined, 10);
    const compactedUsage = { ...usage, input: 8172, contextTokens: 8172, totalTokens: 8172 };
    const compacted = event(
        {
            type: 'context.compaction.ended',
            runId,
            payload: {
                compactionId: 'compaction',
                trigger: 'automatic',
                status: 'succeeded',
                tokensBefore: 8797,
                usage: compactedUsage,
            },
        },
        undefined,
        10,
    );
    const skipped = event(
        {
            type: 'context.compaction.ended',
            runId,
            payload: {
                compactionId: 'skipped',
                trigger: 'automatic',
                status: 'skipped',
                usage,
            },
        },
        undefined,
        11,
    );
    const olderCompaction = event(
        {
            type: 'context.compaction.ended',
            runId,
            payload: {
                compactionId: 'legacy',
                trigger: 'manual',
                status: 'succeeded',
                tokensBefore: 8797,
            },
        },
        undefined,
        12,
    );
    const restoredAnswer = {
        ...answer,
        type: 'message.ended' as const,
        runId,
        payload: { ...message, usage, content: [textPart('完整回答')] },
    };
    const history = [start, restoredAnswer, compacted, skipped, olderCompaction];

    [start, answer, compacted, skipped, olderCompaction, restoredAnswer].forEach(chat.receive);
    expect(chat.getSnapshot().messages[0].blocks).toMatchObject([{ text: '完整回答' }]);
    expect(chat.getSnapshot().contextUsage?.usage).toEqual(compactedUsage);
    expect(createHistoryState(history).contextUsage?.usage).toEqual(compactedUsage);

    const nextUsage = { ...usage, input: 8400, totalTokens: 8400 };
    chat.receive(event({ type: 'message.ended', runId, payload: { ...message, messageId: 'next', usage: nextUsage } }, undefined, 13));
    expect(chat.getSnapshot().contextUsage?.usage).toEqual(nextUsage);
});

test('tool progress received before ownership is retained with the right message', () => {
    const event = eventFactory();
    const runId = 'run';
    const captured = [
        event({ type: 'run.started', runId, payload: null }),
        event({ type: 'tool.execution.started', runId, payload: { toolCallId: 'call', toolName: 'read' } }),
        event({ type: 'tool.execution.ended', runId, payload: { toolCallId: 'call', status: 'failed', error: { message: 'failed' } } }),
        event({ type: 'tool.call.ready', runId, payload: { toolCallId: 'call', messageId: 'owner', toolName: 'read' } }),
        event({
            type: 'message.ended',
            runId,
            payload: { messageId: 'owner', role: 'assistant', content: [{ kind: 'tool_call', partIndex: 3, toolCallId: 'call' }] },
        }),
    ];
    const state = captured.reduce(reduceChatEvent, createChatState());
    expect(state.unattachedTools).toEqual({});
    expect(state.messages).toMatchObject([{ wireId: 'owner', blocks: [{ index: 3, status: 'error', output: 'failed' }] }]);
});

test('pause and resume keep the same run, and retry and compaction retain their payloads', () => {
    const event = eventFactory();
    const runId = 'run';
    const chat = new ChatSession();
    chat.receive(event({ type: 'run.started', runId, payload: null }));
    chat.receive(event({ type: 'run.paused', runId, payload: { yielded: true, awaiting: true } }));
    expect(chat.getSnapshot().runs[0].paused).toBe(true);
    expect(chat.getSnapshot().activity).toEqual({ phase: 'awaiting' });
    chat.receive(event({ type: 'run.resumed', runId, payload: null }));
    chat.receive(
        event({ type: 'retry.started', runId, payload: { attempt: 1, maxAttempts: 2, delayMs: 100, error: { message: 'timeout' } } }),
    );
    expect(chat.getSnapshot().activity).toEqual({ phase: 'retrying', attempt: 1, maxAttempts: 2, delayMs: 100, error: 'timeout' });
    const compacted = event({
        type: 'context.compaction.ended',
        payload: { compactionId: 'compaction', trigger: 'manual', status: 'succeeded' },
    });
    chat.receive(compacted);
    chat.receive(event({ type: 'run.ended', runId, payload: { status: 'failed', error: { message: 'model unavailable' } } }));
    expect(chat.getSnapshot()).toMatchObject({ status: 'error', error: 'model unavailable', compactions: { compaction: compacted } });
    expect(chat.getSnapshot().runs).toHaveLength(1);
});

test('an in-flight history read does not replace a newly started run', async () => {
    const chat = new ChatSession();
    const event = eventFactory();
    const history = Promise.withResolvers<AgentEvent[]>();
    const restoring = chat.restoreHistory(() => history.promise);
    expect(chat.restoreHistory(() => history.promise)).toBe(restoring);
    chat.receive(event({ type: 'run.started', runId: 'new-run', payload: null }));
    history.resolve([event({ type: 'run.started', runId: 'old-run', payload: null })]);
    await restoring;
    expect(chat.getSnapshot().runs.map(({ id }) => id)).toEqual(['new-run']);
});

test('history derives resumed runs from the absence of a user message', () => {
    const event = eventFactory();
    const history = [
        event({ type: 'run.started', runId: 'first', payload: null }),
        event({ type: 'message.ended', runId: 'first', payload: { messageId: 'question', role: 'user', content: [textPart('问题')] } }),
        event({ type: 'run.ended', runId: 'first', payload: { status: 'cancelled' } }),
        event({ type: 'run.started', runId: 'continued', payload: null }),
        event({
            type: 'message.ended',
            runId: 'continued',
            payload: { messageId: 'answer', role: 'assistant', content: [textPart('继续')] },
        }),
        event({ type: 'run.ended', runId: 'continued', payload: { status: 'succeeded' } }),
        event({ type: 'run.started', runId: 'followup', payload: null }),
        event({ type: 'message.ended', runId: 'followup', payload: { messageId: 'next', role: 'user', content: [textPart('后续')] } }),
    ];
    expect(createHistoryState(history).runs.map(({ id, resumed }) => ({ id, resumed }))).toEqual([
        { id: 'first', resumed: undefined },
        { id: 'continued', resumed: true },
        { id: 'followup', resumed: undefined },
    ]);
});

test('chat input preserves steer and aside modes', () => {
    expect(chatInput('插话', 'steer')).toMatchObject({ kind: 'user-input', mode: 'steer', prompt: '插话' });
    expect(chatInput('旁注', 'aside')).toMatchObject({ kind: 'user-input', mode: 'aside', prompt: '旁注' });
});

test('chat input forwards attachments in send order with name and an octet-stream fallback', () => {
    expect(
        chatInput('看图', 'steer', [
            { name: '截图.png', path: '/tmp/a.png', mime: 'image/png' },
            { name: 'notes.bin', path: '/tmp/b.bin', mime: '' },
        ]),
    ).toMatchObject({
        kind: 'user-input',
        mode: 'steer',
        prompt: '看图',
        attachments: [
            { index: 0, name: '截图.png', path: '/tmp/a.png', detail: '', mime: 'image/png' },
            { index: 1, name: 'notes.bin', path: '/tmp/b.bin', detail: '', mime: 'application/octet-stream' },
        ],
    });
});

test('run waits for task completion and preserves the terminal status reported by the agent', async () => {
    const event = eventFactory();
    const chat = new ChatSession();
    await chat.run(async (receive) => {
        receive(event({ type: 'run.started', runId: 'run', payload: null }));
        receive(event({ type: 'run.ended', runId: 'run', payload: { status: 'failed', error: { message: 'failed' } } }));
    });
    expect(chat.getSnapshot()).toMatchObject({ status: 'error', error: 'failed' });
});
