import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import vm from 'node:vm';
import { ChatSession } from '../src/features/chat/model/session.ts';
import type { ChatSourceFactory } from '../src/features/chat/model/types.ts';
import type { ChatRuntimeSnapshot, Events } from '../service/chat/chatRuntime.events.ts';

interface Transport {
    send(sessionId: string, prompt: string, requestId: string): Promise<string>;
    abort(sessionId: string, requestId: string): Promise<void>;
    subscribe(receive: (event: Events['event']) => void): () => void;
    snapshot?(sessionId: string): Promise<ChatRuntimeSnapshot>;
    observe?(listener: (connected: boolean) => void): () => void;
}

async function desktopAdapter(transport: Transport) {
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
    const module = { exports: {} as typeof import('../src/features/chat/model/desktop-source.ts') };
    vm.runInNewContext(bundle.outputFiles[0].text, {
        module,
        exports: module.exports,
        crypto,
        Error,
        require: () => ({
            desktop: { chatRuntime: { send: transport.send, abort: transport.abort, snapshot: transport.snapshot } },
            events: { chatRuntime: { event: transport.subscribe } },
            observeThreadConnection: (_group: string, listener: (connected: boolean) => void) => transport.observe?.(listener) ?? (() => {}),
        }),
    });
    return module.exports;
}

async function source(transport: Transport): Promise<ChatSourceFactory> {
    return (await desktopAdapter(transport)).createDesktopChatSource;
}

test('entering a session attaches to the current request and applies only events after the snapshot', async () => {
    let receive: ((event: Events['event']) => void) | undefined;
    const snapshot = Promise.withResolvers<ChatRuntimeSnapshot>();
    const stopped: string[] = [];
    const { connectDesktopChat } = await desktopAdapter({
        async send() { throw new Error('Opening a page must not send a prompt'); },
        async abort(sessionId, requestId) { stopped.push(`${sessionId}/${requestId}`); },
        subscribe(listener) {
            receive = listener;
            return () => { receive = undefined; };
        },
        snapshot(sessionId) {
            expect(sessionId).toBe('session-1');
            expect(receive).toBeDefined();
            return snapshot.promise;
        },
    });
    const chat = new ChatSession();
    const captured = new ChatSession();
    const delta = (text: string) => ({
        type: 'message_update',
        assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: text },
    } as const);
    captured.receive({ type: 'agent_start' });
    captured.receive(delta('前半段'));
    const connection = connectDesktopChat(chat, 'session-1', () => {});
    try {
        const request = { sessionId: 'session-1', requestId: 'already-running' };
        receive!({ ...request, sequence: 7, event: delta('前半段') });
        receive!({ ...request, sessionId: 'another-session', sequence: 8, event: delta('无关消息') });
        receive!({ ...request, sequence: 9, event: delta('后半段') });
        snapshot.resolve({ history: [], sequence: 7, requests: [{ requestId: request.requestId, state: captured.getSnapshot() }] });
        await connection.ready;
        expect(chat.getSnapshot()).toMatchObject({
            status: 'running',
            messages: [{ blocks: [{ text: '前半段后半段' }] }],
        });
        await connection.stop();
        expect(stopped).toEqual(['session-1/already-running']);
        receive!({ ...request, sequence: 10, status: 'cancelled' });
        expect(chat.getSnapshot().status).toBe('cancelled');
    } finally {
        connection.dispose();
    }
    expect(receive).toBeUndefined();
});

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
                sequence: 1,
                event: {
                    type: 'message_update',
                    assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: '部分回答' },
                },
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
    receive!({ sessionId: 'session-1', requestId: 'other-id', sequence: 2, status: 'complete' });
    receive!({ sessionId: 'session-2', requestId: requestId!, sequence: 3, status: 'complete' });
    expect(chat.getSnapshot().messages[0].blocks[0]).toMatchObject({ text: '部分回答', status: 'streaming' });
    expect(chat.getSnapshot().status).toBe('running');
    receive!({ sessionId: 'session-1', requestId: requestId!, sequence: 4, status: 'error', error: 'worker request failed' });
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
            receive({ sessionId, requestId: id, sequence: 1, status: 'cancelled' });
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
