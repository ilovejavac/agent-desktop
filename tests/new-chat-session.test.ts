import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import vm from 'node:vm';
import { composeUserPrompt } from '../src/features/chat/model/user-prompt.ts';

interface SessionTransport {
    create(session: { id: string; title: string }): Promise<unknown>;
    list(): Promise<{ id: string; title: string }[]>;
}

type TitleListener = (event: { sessionId: string; title: string }) => void;

async function newSessionModel(
    session: SessionTransport,
    write?: (text: string) => Promise<string>,
    titleListeners?: Set<TitleListener>,
) {
    const bundle = await build({
        entryPoints: ['src/features/chat/model/new-session.ts'],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'cjs',
        external: ['@/shared/lib/ipc.ts'],
    });
    const module = { exports: {} as typeof import('../src/features/chat/model/new-session.ts') };
    vm.runInNewContext(bundle.outputFiles[0].text, {
        module,
        exports: module.exports,
        crypto,
        Event,
        EventTarget,
        TextEncoder,
        require: () => ({
            desktop: { session, textFile: { write } },
            events: {
                chatRuntime: {
                    title(listener: TitleListener) {
                        titleListeners?.add(listener);
                        return () => titleListeners?.delete(listener);
                    },
                },
            },
            isDesktop: true,
        }),
    });
    return module.exports;
}

test('new chat keeps the provisional title and applies the Agent Core title event', async () => {
    const original = `${'甲'.repeat(29)}👩🏽‍💻${'后续内容'.repeat(800)}`;
    const attachment = '/tmp/chat-attachments/pasted-text-650e8400-e29b-41d4-a716-446655440000.txt';
    const persisted = Promise.withResolvers<void>();
    const created: { id: string; title: string }[] = [];
    const titleListeners = new Set<TitleListener>();
    const model = await newSessionModel({
        async create(session) {
            await persisted.promise;
            created.push(session);
        },
        async list() { return created; },
    }, async (text) => {
        expect(text).toBe(original);
        return attachment;
    }, titleListeners);

    const id = model.createChatSession(original);
    const title = `${'甲'.repeat(29)}👩🏽‍💻`;
    expect(model.getChatSessionsSnapshot().sessions).toEqual([{ id, title }]);
    expect(created).toEqual([]);
    expect(titleListeners.size).toBe(1);
    const leaving = new AbortController();
    const abandoned = model.takeInitialPrompt(id, Promise.resolve(), leaving.signal);
    leaving.abort();
    const returning = new AbortController();
    const initial = model.takeInitialPrompt(id, Promise.resolve(), returning.signal);

    persisted.resolve();
    expect(await abandoned).toBeUndefined();
    expect(await initial).toBe(attachment);
    expect(await model.takeInitialPrompt(id, Promise.resolve(), returning.signal)).toBeUndefined();
    expect(created).toEqual([{ id, title }]);

    for (const listener of titleListeners) listener({ sessionId: id, title: 'AI 标题' });
    expect(model.getChatSessionsSnapshot().sessions).toEqual([{ id, title: 'AI 标题' }]);
});

test('the unsaved sidebar entry is removed if persistence rejects the new session', async () => {
    const model = await newSessionModel({
        async create() { throw new Error('disk unavailable'); },
        async list() { return []; },
    });
    const id = model.createChatSession('Opening message');
    expect(model.getChatSessionsSnapshot().sessions.map((session) => session.id)).toEqual([id]);
    await expect(model.takeInitialPrompt(id, Promise.resolve(), new AbortController().signal)).rejects.toThrow('disk unavailable');
    expect(model.getChatSessionsSnapshot().sessions).toEqual([]);
});

test('a long first prompt keeps the skill reference inline and uses its name in the title', async () => {
    const model = await newSessionModel({
        async create() {},
        async list() { return []; },
    }, async () => { throw new Error('A prompt with a skill must stay inline'); });
    const skill = { name: 'my-skill', path: '/tmp/skill directory/SKILL.md' };
    const body = ` ${'正文'.repeat(1500)}`;
    const id = model.createChatSession([skill, body]);
    expect(model.getChatSessionsSnapshot().sessions[0].title).toBe(`my-skill ${'正文'.repeat(11).slice(0, 21)}`);
    expect(await model.takeInitialPrompt(id, Promise.resolve(), new AbortController().signal)).toBe(`## My request:\n[$my-skill](${skill.path})${body}`);
});

test('the initial handoff carries prepared attachments alongside the prompt', async () => {
    const model = await newSessionModel({
        async create() {},
        async list() { return []; },
    });
    const attachments = [{ name: '截图.png', path: '/tmp/a.png', mime: 'image/png' }];
    const id = model.createChatSession({ draft: ['看图'], attachments });
    expect(await model.takeInitialPromptPayload(id, Promise.resolve(), new AbortController().signal)).toEqual({
        prompt: composeUserPrompt('看图', attachments, false),
        attachments,
    });
});

test('an attachment-only first message gets a non-empty provisional title without a frontend title request', async () => {
    const created: { id: string; title: string }[] = [];
    const model = await newSessionModel({
        async create(session) { created.push(session); },
        async list() { return created; },
    });
    const attachments = [{ name: 'system.md', path: '/tmp/system.md', mime: 'text/markdown' }];
    const id = model.createChatSession({ draft: [], attachments });

    expect(await model.takeInitialPromptPayload(id, Promise.resolve(), new AbortController().signal)).toEqual({
        prompt: composeUserPrompt('', attachments, false),
        attachments,
    });
    expect(created).toEqual([{ id, title: 'system.md' }]);
});
