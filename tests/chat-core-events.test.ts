import { expect, test } from 'bun:test';
import { createAgentEventMapper } from '@wali/agent-core';
import { ChatSession } from '../src/features/chat/model/session.ts';

test('installed core emits only deltas that the renderer merges without jumping ahead', () => {
    const map = createAgentEventMapper();
    const chat = new ChatSession(() => 0);
    const partial = { role: 'assistant', timestamp: 1, content: [{ type: 'text', text: '自动化使用' }] };
    const receive = (event: Parameters<typeof map>[0]) => {
        const wire = map(event)!;
        if (wire.assistantMessageEvent) {
            expect(wire.assistantMessageEvent).not.toHaveProperty('content');
            expect(wire.assistantMessageEvent).not.toHaveProperty('partial');
        }
        chat.receive(wire);
    };
    receive({ type: 'agent_start' });
    receive({ type: 'turn_start' });
    receive({ type: 'message_start', message: partial } as never);
    expect(chat.getSnapshot().messages[0].blocks).toEqual([]);
    const snapshots: string[] = [];
    for (const delta of ['自动', '化', '使用']) {
        receive({
            type: 'message_update',
            message: partial,
            assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta, partial },
        } as never);
        const block = chat.getSnapshot().messages[0].blocks[0];
        if (block.type === 'text') snapshots.push(block.text);
    }
    expect(snapshots).toEqual(['自动', '自动化', '自动化使用']);
});
