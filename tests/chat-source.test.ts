import { describe, expect, test } from 'bun:test';
import { createTaskChatSource } from '../src/features/chat/model/task-source.ts';
import { ChatSession } from '../src/features/chat/model/session.ts';
import type { ChatEvent, ChatEventSource } from '../src/features/chat/model/types.ts';

const wireEvents: ChatEvent[] = [
    { type: 'agent_start' },
    { type: 'turn_start' },
    { type: 'message_start', message: { role: 'assistant', timestamp: 1, content: [] } },
    { type: 'message_update', assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: '中文答案' } },
    { type: 'message_end', message: { role: 'assistant', timestamp: 1, content: [{ type: 'text', text: '中文答案' }] } },
    { type: 'agent_settled', aborted: false },
    { type: 'done' },
];

describe('chat sources', () => {
    test('publishes partial deltas while the source promise is still pending', async () => {
        const chat = new ChatSession();
        const end = Promise.withResolvers<void>();
        const observed: string[] = [];
        const off = chat.subscribe(() => {
            const block = chat.getSnapshot().messages[0]?.blocks[0];
            if (block && block.type === 'text') observed.push(block.text);
        });
        const running = chat.run(async (receive) => {
            for (const event of wireEvents.slice(0, 4)) receive(event);
            await end.promise;
        });
        await Promise.resolve();
        expect(observed).toEqual(['中文答案']);
        expect(chat.getSnapshot().status).toBe('running');
        end.resolve();
        await running;
        off();
    });
    test('task event subscriptions produce the transcript and unsubscribe', async () => {
        const viaTask = new ChatSession(() => 1_000);
        const result = Promise.withResolvers<void>();
        let receive: ((event: ChatEvent) => void) | undefined;
        let off = 0;
        const source = createTaskChatSource({ result: result.promise, abort: async () => {} }, (listener) => {
            receive = listener;
            return () => {
                off++;
            };
        });
        const running = viaTask.run(source);
        for (const event of wireEvents) receive!(event);
        result.resolve();
        await running;
        expect(viaTask.getSnapshot()).toMatchObject({ status: 'complete' });
        expect(viaTask.getSnapshot().messages[0].blocks[0]).toMatchObject({
            text: '中文答案',
            status: 'complete',
        });
        expect(off).toBe(1);
    });

    test('task failure and cancellation close partial messages and release subscriptions', async () => {
        const session = new ChatSession();
        const result = Promise.withResolvers<void>();
        let off = 0,
            aborted = 0;
        const source = createTaskChatSource(
            {
                result: result.promise,
                abort: async () => {
                    aborted++;
                    result.reject(new Error('cancelled'));
                },
            },
            (receive) => {
                receive(wireEvents[0]);
                receive(wireEvents[1]);
                receive(wireEvents[2]);
                receive(wireEvents[3]);
                return () => {
                    off++;
                };
            },
        );
        const running = session.run(source);
        session.stop();
        await running;
        expect(aborted).toBe(1);
        expect(off).toBe(1);
        expect(session.getSnapshot().status).toBe('cancelled');
        expect(session.getSnapshot().messages[0].blocks[0].status).toBe('cancelled');
        await session.run(async () => {
            throw new Error('task failed');
        });
        expect(session.getSnapshot()).toMatchObject({ status: 'error', error: 'task failed' });
    });

    test('a task that resolves after an assistant error does not report success', async () => {
        const chat = new ChatSession();
        await chat.run(async (receive) => {
            receive({ type: 'turn_start' });
            receive({
                type: 'message_end',
                message: { role: 'assistant', content: [], stopReason: 'error', errorMessage: 'provider failed' },
            });
        });
        expect(chat.getSnapshot()).toMatchObject({ status: 'error', error: 'provider failed' });
    });

    test('cancels a task created after the caller already stopped', async () => {
        const controller = new AbortController();
        controller.abort();
        const result = Promise.withResolvers<void>();
        let aborted = 0,
            subscribed = 0;
        const source = createTaskChatSource(
            {
                result: result.promise,
                abort: async () => {
                    aborted++;
                    result.resolve();
                },
            },
            () => {
                subscribed++;
                return () => {};
            },
        );
        await expect(source(() => {}, controller.signal)).rejects.toThrow();
        expect(aborted).toBe(1);
        expect(subscribed).toBe(0);
    });

    test('active runs cannot interleave; following runs append without resetting prior messages', async () => {
        const session = new ChatSession();
        const result = Promise.withResolvers<void>();
        const source: ChatEventSource = async (receive) => {
            for (const event of wireEvents.slice(0, 4)) receive(event);
            await result.promise;
        };
        const first = session.run(source);
        await session.run(async () => {
            throw new Error('must not run');
        });
        expect(session.getSnapshot().status).toBe('running');
        result.resolve();
        await first;
        await session.run(async (receive) => {
            for (const event of wireEvents) receive(event);
        });
        expect(session.getSnapshot().messages).toHaveLength(2);
        expect(session.getSnapshot().messages.map((message) => message.turn)).toEqual([1, 2]);
    });
});
