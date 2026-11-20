import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import vm from 'node:vm';

interface SessionTransport {
    create(session: { id: string; title: string }): Promise<unknown>;
    list(): Promise<{ id: string; title: string }[]>;
    generateTitle(id: string, provisionalTitle: string, source: string): Promise<boolean>;
}

async function newSessionModel(session: SessionTransport, write?: (text: string) => Promise<string>) {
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
        require: () => ({ desktop: { session, textFile: { write } }, isDesktop: true }),
    });
    return module.exports;
}

test('new chat keeps the original input title, opens immediately, and refreshes after the AI title arrives', async () => {
    const original = `${'甲'.repeat(29)}👩🏽‍💻${'后续内容'.repeat(800)}`;
    const attachment = '/tmp/chat-attachments/pasted-text-650e8400-e29b-41d4-a716-446655440000.txt';
    const persisted = Promise.withResolvers<void>();
    const renamed = Promise.withResolvers<boolean>();
    const created: { id: string; title: string }[] = [];
    const requested: { id: string; provisionalTitle: string; source: string }[] = [];
    const model = await newSessionModel({
        async create(session) {
            await persisted.promise;
            created.push(session);
        },
        async list() { return created; },
        generateTitle(id, provisionalTitle, source) {
            requested.push({ id, provisionalTitle, source });
            return renamed.promise;
        },
    }, async (text) => {
        expect(text).toBe(original);
        return attachment;
    });
    const updated = Promise.withResolvers<void>();
    const detach = model.subscribeChatSessionChanges(() => {
        if (model.getChatSessionsSnapshot().sessions[0]?.title === 'AI 标题') updated.resolve();
    });
    try {
        const id = model.createChatSession(original);
        const title = `${'甲'.repeat(29)}👩🏽‍💻`;
        expect(model.getChatSessionsSnapshot().sessions).toEqual([{ id, title }]);
        expect(created).toEqual([]);
        expect(requested).toEqual([]);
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
        expect(requested).toEqual([{ id, provisionalTitle: title, source: original.slice(0, 2000) }]);

        created[0] = { id, title: 'AI 标题' };
        renamed.resolve(true);
        await updated.promise;
        expect(model.getChatSessionsSnapshot().sessions).toEqual([{ id, title: 'AI 标题' }]);
    } finally {
        detach();
    }
});

test('the unsaved sidebar entry is removed if persistence rejects the new session', async () => {
    const model = await newSessionModel({
        async create() { throw new Error('disk unavailable'); },
        async list() { return []; },
        async generateTitle() { throw new Error('must not request a title'); },
    });
    const id = model.createChatSession('Opening message');
    expect(model.getChatSessionsSnapshot().sessions.map((session) => session.id)).toEqual([id]);
    await expect(model.takeInitialPrompt(id, Promise.resolve(), new AbortController().signal)).rejects.toThrow('disk unavailable');
    expect(model.getChatSessionsSnapshot().sessions).toEqual([]);
});
