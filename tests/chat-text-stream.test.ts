import { expect, test } from 'bun:test';
import { BufferedAgentEventStream, type AgentStreamClock } from '@wali/agent-core/text-stream';
import { ChatSession } from '../src/features/chat/model/session.ts';
import type { ChatEvent } from '@wali/agent-core';

function coreSource() {
    const chat = new ChatSession(() => 0);
    let now = 0;
    const jobs = new Set<{ at: number; run(): void }>();
    const clock: AgentStreamClock = {
        now: () => now,
        schedule(run, delay) {
            const job = { at: now + delay, run };
            jobs.add(job);
            return () => { jobs.delete(job); };
        },
    };
    const received: ChatEvent[] = [];
    const output = new BufferedAgentEventStream({ send: async (_type, event) => {
        chat.receive(event);
        received.push(event);
        if (event.assistantMessageEvent?.type === 'text_delta') {
            const block = chat.getSnapshot().messages.at(-1)?.blocks.findLast(block => block.type === 'text');
            const prefix = received.filter(e => e.assistantMessageEvent?.type === 'text_delta').map(e => e.assistantMessageEvent!.delta).join('');
            expect(block?.type === 'text' ? block.text : '').toBe(prefix);
        }
    } }, clock);
    const receive = (event: ChatEvent) => { void output.send(event.type, event).catch(() => {}); };
    const advance = async (ms: number) => {
        const end = now + ms;
        for (;;) {
            for (let i = 0; i < 12; i++) await Promise.resolve();
            const next = [...jobs].sort((a, b) => a.at - b.at)[0];
            if (!next || next.at > end) break;
            now = next.at;
            jobs.delete(next);
            next.run();
        }
        now = end;
        for (let i = 0; i < 12; i++) await Promise.resolve();
    };
    return { chat, output, receive, advance, jobs };
}

test('client displays each core-paced delta synchronously and completion arrives after the visible tail', async () => {
    const h = coreSource();
    const answer = 'core 自动缓冲，调用方归并后直接显示。'.repeat(6);
    h.receive({ type: 'turn_start' });
    h.receive({ type: 'message_start', message: { role: 'assistant', content: [] } });
    h.receive({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: answer } });
    h.receive({ type: 'message_end', message: { role: 'assistant', content: answer } });
    h.receive({ type: 'done' });
    await h.advance(300);
    const partial = h.chat.getSnapshot();
    expect(partial.status).toBe('running');
    const block = partial.messages[0].blocks[0];
    expect(block.type === 'text' ? block.text.length : 0).toBeGreaterThan(0);
    expect(block.type === 'text' ? block.text.length : 0).toBeLessThan(answer.length);
    await h.advance(5000);
    await h.output.flush();
    expect(h.chat.getSnapshot().messages[0].blocks[0]).toMatchObject({ text: answer, status: 'complete' });
    expect(h.chat.getSnapshot().status).toBe('complete');
    expect(h.jobs.size).toBe(0);
});

test('client immediately concatenates received thinking and text deltas into their own blocks', () => {
    const chat = new ChatSession();
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'thinking_delta', contentIndex: 0, delta: '先分析' } });
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', contentIndex: 1, delta: '回答' } });
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', contentIndex: 1, delta: '继续' } });
    expect(chat.getSnapshot().messages[0].blocks).toMatchObject([
        { type: 'thinking', text: '先分析' },
        { type: 'text', text: '回答继续' },
    ]);
});

test('history is complete as soon as it is loaded', () => {
    const chat = new ChatSession();
    chat.loadHistory([{
        startedAt: 0, endedAt: 1, status: 'complete',
        user: { role: 'user', content: '历史问题' },
        turns: [{ messages: [{ role: 'assistant', content: '历史正文直接显示' }] }],
    }]);
    expect(chat.getSnapshot().messages[1].blocks[0]).toMatchObject({ text: '历史正文直接显示', status: 'complete' });
    expect(chat.getSnapshot().status).toBe('complete');
});
