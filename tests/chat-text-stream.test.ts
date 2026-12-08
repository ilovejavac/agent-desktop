import { expect, test } from 'bun:test';
import type { AgentEvent, AgentEventDelivery } from '@centlu/agent-core';
import {
    createAgentLifeFromPersistence,
    createMemoryPersistence,
    createSessionStoreFromPersistence,
} from '../node_modules/@centlu/agent-core/src/agent/store/index.ts';
import { SessionManager } from '../node_modules/@centlu/agent-core/src/session-manager.ts';
import { chatInput } from '../service/chat/chat-options.ts';
import { ChatSession } from '../src/features/chat/model/session.ts';
import { chatOptions, eventFactory, textPart } from './chat-fixture.ts';

const sessionId = 'session-1';

async function deliverEvents(
    produce: (publish: (event: AgentEvent) => void) => void | Promise<void>,
    onEvent: (event: AgentEventDelivery) => void,
): Promise<void> {
    const manager = new SessionManager(
        createSessionStoreFromPersistence(createMemoryPersistence()),
        createAgentLifeFromPersistence(createMemoryPersistence()),
        async () => {
            let publish: (event: AgentEvent) => void;
            return {
                subscribe(listener) {
                    publish = listener;
                    return () => {};
                },
                async handleInput() {
                    await produce(publish);
                },
                startHeartbeat() {},
                async waitForEnd() {},
                async dispose() {},
            };
        },
    );
    const unbind = manager.bindListener(sessionId, {
        async onEvent(event) {
            onEvent(event);
        },
    });
    try {
        await manager.submit({ session: sessionId, options: chatOptions, operation: chatInput('stream fixture') });
        await manager.close(sessionId);
    } finally {
        unbind();
    }
}

test('agent core flushes streaming text before a metadata-only message end', async () => {
    const event = eventFactory(sessionId);
    const chat = new ChatSession();
    const deliveries: AgentEventDelivery[] = [];
    const firstDelta = Promise.withResolvers<void>();
    const runId = 'run';
    const messageId = 'message';
    const opening = '逐步显示';
    const tail = '生成的回答。';
    const text = opening + tail;
    await deliverEvents(
        async (publish) => {
            publish(event({ type: 'run.started', runId, payload: null }));
            publish(event({ type: 'message.delta', runId, payload: { messageId, kind: 'text', partIndex: 0, delta: opening } }));
            await firstDelta.promise;
            publish(event({ type: 'message.delta', runId, payload: { messageId, kind: 'text', partIndex: 0, delta: tail } }));
            publish(event({ type: 'message.ended', runId, payload: { messageId, role: 'assistant', content: [textPart(text)] } }));
            publish(event({ type: 'run.ended', runId, payload: { status: 'succeeded' } }));
        },
        (delivery) => {
            deliveries.push(delivery);
            chat.receive(delivery);
            if (delivery.type === 'message.delta') firstDelta.resolve();
        },
    );
    expect(deliveries.map(({ type }) => type)).toEqual(['run.started', 'message.delta', 'message.delta', 'message.ended', 'run.ended']);
    expect(new Set(deliveries.map(({ id }) => id)).size).toBe(deliveries.length);
    expect(deliveries.at(-2)?.payload).toEqual({ messageId, role: 'assistant', content: [textPart(text)] });
    expect(deliveries.at(-1)?.type).toBe('run.ended');
    expect(chat.getSnapshot()).toMatchObject({ status: 'complete', messages: [{ blocks: [{ text, status: 'complete' }] }] });
});

test('cancellation delivers buffered text and the terminal event without waiting for pacing', async () => {
    const event = eventFactory(sessionId);
    const runId = 'interrupted-run';
    const deliveries: AgentEventDelivery[] = [];
    const first = '第一段'.repeat(200);
    const second = '第二段'.repeat(200);
    await deliverEvents(
        (publish) => {
            publish(event({ type: 'run.started', runId, payload: null }));
            publish(event({ type: 'message.delta', runId, payload: { messageId: 'first', kind: 'text', partIndex: 0, delta: first } }));
            publish(
                event({ type: 'message.ended', runId, payload: { messageId: 'first', role: 'assistant', content: [textPart(first)] } }),
            );
            publish(event({ type: 'message.delta', runId, payload: { messageId: 'second', kind: 'text', partIndex: 0, delta: second } }));
            publish(event({ type: 'run.ended', runId, payload: { status: 'cancelled' } }));
        },
        (delivery) => {
            deliveries.push(delivery);
        },
    );

    expect(deliveries.map(({ type }) => type)).toEqual(['run.started', 'message.delta', 'message.ended', 'message.delta', 'run.ended']);
    expect(deliveries[1].payload).toMatchObject({ delta: first });
    expect(deliveries[3].payload).toMatchObject({ delta: second });
    expect(deliveries[4].payload).toEqual({ status: 'cancelled' });
}, 1000);
