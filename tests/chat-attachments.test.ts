import { expect, test } from 'bun:test';
import type { AgentEventDelivery } from '@centlu/agent-core';
import { build } from 'esbuild';
import vm from 'node:vm';
import { resolveChatAttachment } from '../src/features/chat/model/attachment.ts';
import { ChatSession } from '../src/features/chat/model/session.ts';

async function desktopSource() {
    const sent: unknown[][] = [];
    let receive: ((event: AgentEventDelivery) => void) | undefined;
    const bundle = await build({
        entryPoints: ['src/features/chat/model/desktop-source.ts'],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'cjs',
        external: ['@/shared/lib/ipc.ts'],
    });
    const module = { exports: {} as typeof import('../src/features/chat/model/desktop-source.ts') };
    vm.runInNewContext(bundle.outputFiles[0].text, {
        module,
        exports: module.exports,
        crypto,
        require: () => ({
            desktop: {
                chatRuntime: {
                    async send(...args: unknown[]) {
                        sent.push(args);
                    },
                    async resume() {},
                    async abort() {},
                    async snapshot() {
                        return { history: [], hasResumeContext: false, contextWindow: 1 };
                    },
                    async history() {
                        return [];
                    },
                },
            },
            events: {
                chatRuntime: {
                    event(listener: (event: AgentEventDelivery) => void) {
                        receive = listener;
                        return () => {
                            receive = undefined;
                        };
                    },
                },
            },
            observeThreadConnection: () => () => {},
        }),
    });
    return {
        exports: module.exports,
        sent,
        receive: () => receive,
    };
}

test('desktop send forwards prepared attachments, including attachment-only prompts', async () => {
    const { exports, sent } = await desktopSource();
    const chat = new ChatSession();
    const connection = exports.connectDesktopChat(chat, 'session-1', () => {});
    await connection.ready;

    const attachments = [
        { name: '截图.png', path: '/tmp/a.png', mime: 'image/png' },
        { name: 'notes.txt', path: '/tmp/b.txt', mime: 'text/plain' },
    ];
    expect(await connection.send('', 'followup', undefined, attachments)).toBe(true);
    expect(sent[0]).toEqual(['session-1', '', 'followup', undefined, attachments]);
});

test('a mid-generation steer carries attachments to the running session', async () => {
    const { exports, sent, receive } = await desktopSource();
    const chat = new ChatSession();
    const connection = exports.connectDesktopChat(chat, 'session-1', () => {});
    await connection.ready;

    expect(await connection.send('第一问')).toBe(true);
    const listener = receive();
    expect(listener).toBeDefined();
    listener!({
        sessionId: 'session-1',
        id: 'run-started',
        seq: 1,
        timestamp: Date.now(),
        type: 'run.started',
        runId: 'run-1',
        payload: null,
    } as AgentEventDelivery);

    const attachments = [{ name: '图.png', path: '/tmp/steer.png', mime: 'image/png' }];
    expect(await connection.send('插话', 'steer', undefined, attachments)).toBe(true);
    expect(sent[1]).toEqual(['session-1', '插话', 'steer', undefined, attachments]);
});

test('files with a real disk path keep their path and use the octet-stream MIME fallback', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: '' });
    const saves: unknown[] = [];
    const attachment = await resolveChatAttachment(
        { id: 'photo', name: 'photo.png', file },
        {
            getPathForFile: () => '/Users/me/photo.png',
            save: async (input) => {
                saves.push(input);
                return '/should-not-be-used';
            },
        },
    );
    expect(attachment).toEqual({ name: 'photo.png', path: '/Users/me/photo.png', mime: 'application/octet-stream' });
    expect(saves).toEqual([]);
});

test('clipboard screenshots without a disk path are saved to the attachment directory', async () => {
    const bytes = new Uint8Array([137, 80, 78, 71]);
    const file = new File([bytes], 'image.png', { type: 'image/png' });
    const saves: { name: string; mime: string; bytes: Uint8Array }[] = [];
    const attachment = await resolveChatAttachment(
        { id: 'screenshot', name: 'image.png', file },
        {
            getPathForFile: () => '',
            save: async (input) => {
                saves.push(input);
                return '/data/chat-attachments/attachment-uuid.png';
            },
        },
    );
    expect(attachment).toEqual({ name: 'image.png', path: '/data/chat-attachments/attachment-uuid.png', mime: 'image/png' });
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ name: 'image.png', mime: 'image/png' });
    expect(new Uint8Array(saves[0].bytes)).toEqual(bytes);
});

test('an attachment without any path source is rejected', async () => {
    await expect(
        resolveChatAttachment({ id: 'missing', name: 'missing.txt' }, { save: async () => '' }),
    ).rejects.toThrow('ATTACHMENT_PATH_UNAVAILABLE');
});
