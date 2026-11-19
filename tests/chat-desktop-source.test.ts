import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import vm from 'node:vm';
import { ChatSession } from '../src/features/chat/model/session.ts';
import type { ChatSourceFactory } from '../src/features/chat/model/types.ts';
import type { Events } from '../service/chat/chatRuntime.events.ts';

interface Transport {
    send(sessionId: string, prompt: string, requestId: string): Promise<string>;
    abort(sessionId: string, requestId: string): Promise<void>;
    subscribe(receive: (event: Events['event']) => void): () => void;
}

async function source(transport: Transport): Promise<ChatSourceFactory> {
    const bundle = await build({
        entryPoints: ['src/features/chat/model/desktop-source.ts'],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'cjs',
        plugins: [
            {
                name: 'desktop-transport',
                setup(b) {
                    b.onResolve({ filter: /^@\/shared\/lib\/ipc\.ts$/ }, () => ({ path: 'desktop-transport', external: true }));
                },
            },
        ],
    });
    const module = { exports: {} as { createDesktopChatSource: ChatSourceFactory } };
    vm.runInNewContext(bundle.outputFiles[0].text, {
        module,
        exports: module.exports,
        crypto,
        Error,
        require: () => ({
            desktop: { chatRuntime: { send: transport.send, abort: transport.abort } },
            events: { chatRuntime: { event: transport.subscribe } },
            observeThreadConnection: () => () => {},
        }),
    });
    return module.exports.createDesktopChatSource;
}

test('desktop chat subscribes before sending and waits for its own terminal event', async () => {
    let receive: ((event: Events['event']) => void) | undefined;
    let requestId: string;
    let detached = 0;
    const createSource = await source({
        async send(sessionId, prompt, id) {
            expect([sessionId, prompt]).toEqual(['session-1', '问题']);
            requestId = id;
            receive!({
                sessionId,
                requestId,
                event: { type: 'message_update', assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: '部分回答' } },
            });
            return id;
        },
        async abort() {},
        subscribe(listener) {
            receive = listener;
            return () => {
                detached++;
            };
        },
    });
    const chat = new ChatSession();
    const running = chat.run(createSource('问题', 'session-1'));
    await Promise.resolve();
    receive!({ sessionId: 'session-1', requestId: 'other-id', status: 'complete' });
    receive!({ sessionId: 'session-2', requestId: requestId!, status: 'complete' });
    expect(chat.getSnapshot().messages[0].blocks[0]).toMatchObject({ text: '部分回答', status: 'streaming' });
    expect(chat.getSnapshot().status).toBe('running');
    receive!({ sessionId: 'session-1', requestId: requestId!, status: 'error', error: 'worker request failed' });
    await running;
    expect(chat.getSnapshot()).toMatchObject({ status: 'error', error: 'worker request failed' });
    expect(detached).toBe(1);
});

test('stopping during admission aborts the same request once accepted', async () => {
    const admitted = Promise.withResolvers<void>();
    let receive: (event: Events['event']) => void;
    let requestId: string;
    let aborted = 0;
    const createSource = await source({
        async send(_session, _prompt, id) {
            requestId = id;
            await admitted.promise;
            return id;
        },
        async abort(sessionId, id) {
            expect([sessionId, id]).toEqual(['session-1', requestId]);
            aborted++;
            receive({ sessionId, requestId: id, status: 'cancelled' });
        },
        subscribe(listener) {
            receive = listener;
            return () => {};
        },
    });
    const chat = new ChatSession();
    const running = chat.run(createSource('问题', 'session-1'));
    chat.stop();
    expect(aborted).toBe(0);
    admitted.resolve();
    await running;
    expect(aborted).toBe(1);
    expect(chat.getSnapshot().status).toBe('cancelled');
});
