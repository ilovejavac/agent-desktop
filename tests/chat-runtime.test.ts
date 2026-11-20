import { afterEach, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { appendFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { isTask } from '../electron/thread/contract.ts';
import type { AgentInput, AgentReceiveOptions, CreateAgentSessionOptions } from '@wali/agent-core';
import type { Events } from '../service/chat/chatRuntime.events.ts';

const directories: string[] = [];

async function historyDirectory() {
    const directory = await mkdtemp(join(tmpdir(), 'wali-chat-history-'));
    directories.push(directory);
    return directory;
}

afterEach(async () => {
    await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

async function runtime(
    receive: (input: AgentInput, options: AgentReceiveOptions) => Promise<void>,
    directory?: string,
    onCreate?: (options: CreateAgentSessionOptions) => Promise<void>,
) {
    directory ??= await historyDirectory();
    const bundle = await build({
        entryPoints: ['service/chat/chatRuntime.worker.ts'],
        bundle: true,
        write: false,
        platform: 'node',
        format: 'cjs',
        external: ['@wali/agent-core', '~/electron/service.ts', 'bun:sqlite'],
        logLevel: 'silent',
    });
    const events: Events['event'][] = [];
    const activityUpdates: unknown[] = [];
    const waiters = new Set<(event: Events['event']) => void>();
    const sessions: FakeSession[] = [];
    class FakeSession {
        closed = false;
        closedPromise = Promise.withResolvers<void>();
        constructor(readonly id: string) {}
        static async create(options: CreateAgentSessionOptions) {
            await onCreate?.(options);
            const session = new FakeSession(options.id);
            sessions.push(session);
            return session;
        }
        receive = receive;
        close = () => this.closedPromise.promise;
        expire() {
            this.closed = true;
            this.closedPromise.resolve();
        }
    }

    const module = { exports: {} as typeof import('../service/chat/chatRuntime.worker.ts') };
    const process = { env: { WALI_JSON_DATA_DIR: directory, WALI_DATABASE_PATH: join(directory, 'wali.sqlite3') } };
    vm.runInNewContext(bundle.outputFiles[0].text, {
        module,
        exports: module.exports,
        AbortController,
        Error,
        process,
        require(id: string) {
            if (id === 'node:process') return process;
            if (id === '@wali/agent-core') return { AgentSessionService: FakeSession };
            if (id === '~/electron/service.ts')
                return { emit: { chatRuntime: {
                    event: async (event: Events['event']) => {
                        events.push(event);
                        for (const waiter of waiters) waiter(event);
                    },
                    activity: async (update: unknown) => { activityUpdates.push(update); },
                } } };
            return require(id);
        },
    });
    function waitFor(match: (event: Events['event']) => boolean): Promise<Events['event']> {
        const existing = events.find(match);
        if (existing) return Promise.resolve(existing);
        return new Promise((resolve) => {
            const listener = (event: Events['event']) => {
                if (!match(event)) return;
                waiters.delete(listener);
                resolve(event);
            };
            waiters.add(listener);
        });
    }
    const terminal = (id: string) => waitFor((event) => event.requestId === id && 'status' in event);
    return { ...module.exports.default, events, activityUpdates, sessions, terminal, waitFor };
}

test('session activity includes admitted requests and clears only after the last one settles', async () => {
    const releaseFirst = Promise.withResolvers<void>();
    const releaseSecond = Promise.withResolvers<void>();
    const chat = await runtime(({ prompt }) => prompt === 'first' ? releaseFirst.promise : releaseSecond.promise);
    try {
        expect(chat.activity()).toEqual({ revision: 0, sessionIds: [] });
        await chat.send('session-1', 'first', 'first-id');
        await chat.send('session-1', 'second', 'second-id');
        expect(chat.activity()).toEqual({ revision: 1, sessionIds: ['session-1'] });
        releaseFirst.resolve();
        await chat.terminal('first-id');
        expect(chat.activity()).toEqual({ revision: 1, sessionIds: ['session-1'] });
        releaseSecond.resolve();
        await chat.terminal('second-id');
        expect(chat.activity()).toEqual({ revision: 2, sessionIds: [] });
        expect(chat.activityUpdates).toEqual([
            { revision: 1, sessionIds: ['session-1'] },
            { revision: 2, sessionIds: [] },
        ]);
    } finally {
        releaseFirst.resolve();
        releaseSecond.resolve();
    }
});

test('chat forwards only the attachment path to the agent and restores it from history', async () => {
    const directory = await historyDirectory();
    const path = join(directory, 'chat-attachments', 'pasted-text-650e8400-e29b-41d4-a716-446655440000.txt');
    let sent = '';
    const chat = await runtime(async ({ prompt }) => { sent = prompt; }, directory);
    await chat.send('session-1', path, 'attachment');
    expect(await chat.terminal('attachment')).toMatchObject({ status: 'complete' });
    expect(sent).toBe(path);
    const reopened = await runtime(async () => {}, directory);
    expect((await reopened.history('session-1'))[0]?.user.content).toBe(path);
});

test('session creation prepares a single journal and reuses it after reopening', async () => {
    const directory = await historyDirectory();
    const sessionId = '../session-1';
    const sessionKey = createHash('sha256').update(sessionId).digest('hex');
    const filename = `${sessionKey}.jsonl`;
    const historyRoot = join(directory, 'sessions', '2026', '11', '05');
    const path = join(historyRoot, filename);
    const db = new Database(join(directory, 'wali.sqlite3'));
    db.run('CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT NOT NULL, storage TEXT NOT NULL) STRICT');
    db.run('INSERT INTO sessions VALUES (?, ?, ?)', [sessionId, 'Original', path]);
    db.close();
    const initialSizes: number[] = [];
    const createRuntime = () => runtime(async () => {}, directory, async () => {
        initialSizes.push((await readFile(path)).length);
    });

    const chat = await createRuntime();
    await chat.send(sessionId, 'first', 'first-id');
    await chat.terminal('first-id');
    await chat.send(sessionId, 'second', 'second-id');
    await chat.terminal('second-id');
    const original = await readFile(path, 'utf8');
    await appendFile(path, '{"type":"message","message":');

    const reopened = await createRuntime();
    await reopened.send(sessionId, 'third', 'first-id');
    await reopened.terminal('first-id');
    expect(initialSizes).toEqual([0, Buffer.byteLength(original)]);
    expect(await readdir(historyRoot)).toEqual([filename]);
    const appended = await readFile(path, 'utf8');
    expect(appended.startsWith(original)).toBe(true);
    expect((await reopened.history(sessionId)).map(({ user }) => user.content)).toEqual(['first', 'second', 'third']);
});

test('reopens the indexed compaction checkpoint with subsequent short-term context', async () => {
    const directory = await historyDirectory();
    const database = join(directory, 'wali.sqlite3');
    const sessionId = 'context-session';
    let persistence: CreateAgentSessionOptions['persistence'];
    const chat = await runtime(async ({ prompt }, receiveOptions) => {
        const store = persistence!.contextStore;
        if (prompt === 'compact') {
            const { requestId } = receiveOptions;
            expect(requestId).toBe('compaction-request');
            await store.save(sessionId, 'compressed', requestId);
        } else if (prompt === 'compact again') {
            await store.save(sessionId, 'new checkpoint', receiveOptions.requestId);
        } else await store.save(sessionId, 'compressed and recent');
    }, directory, async (options) => { persistence = options.persistence; });
    await chat.send(sessionId, 'compact', 'compaction-request');
    expect(await chat.terminal('compaction-request')).toMatchObject({ status: 'complete' });
    await chat.send(sessionId, 'next', 'ordinary-request');
    expect(await chat.terminal('ordinary-request')).toMatchObject({ status: 'complete' });

    const db = new Database(database, { readonly: true });
    try {
        const query = db.query<{ storage: string; requestid: string }, [string]>('SELECT storage, requestid FROM sessions WHERE id = ?');
        const record = query.get(sessionId)!;
        expect(record.requestid).toBe('compaction-request');
        const base = record.storage.slice(0, -'.jsonl'.length);
        await mkdir(`${base}.context.${createHash('sha256').update('failed-compaction').digest('hex')}.jsonl`);
        await chat.send(sessionId, 'compact again', 'failed-compaction');
        expect(await chat.terminal('failed-compaction')).toMatchObject({ status: 'error' });
        expect(query.get(sessionId)?.requestid).toBe('compaction-request');
        await writeFile(`${base}.context.jsonl`, 'stale unindexed checkpoint');
    } finally {
        db.close();
    }
    const reopened = await runtime(async () => {}, directory, async ({ persistence }) => {
        expect(await persistence!.contextStore.load(sessionId)).toBe('compressed and recent');
    });
    await reopened.send(sessionId, 'new', 'after-restart');
    expect(await reopened.terminal('after-restart')).toMatchObject({ status: 'complete' });
    expect((await reopened.history(sessionId)).map(({ user }) => user.content)).toEqual(['compact', 'next', 'compact again', 'new']);
});

test('history includes earlier per-request files alongside the session journal', async () => {
    const directory = await historyDirectory();
    const sessionId = 'session-1';
    const sessionKey = createHash('sha256').update(sessionId).digest('hex');
    const legacyDirectory = join(directory, 'chat-history', sessionKey);
    await mkdir(legacyDirectory, { recursive: true });
    const legacy = [{ type: 'start', prompt: 'legacy', at: 1 }, { type: 'end', status: 'complete', at: 2 }];
    await writeFile(join(legacyDirectory, 'old-request.jsonl'), `${legacy.map((entry) => JSON.stringify(entry)).join('\n')}\n`);
    const legacyContext = join(directory, 'chat-context');
    await mkdir(legacyContext);
    await writeFile(join(legacyContext, `${sessionKey}.jsonl`), 'old-checkpoint\n');

    const chat = await runtime(async () => {}, directory, async ({ persistence }) => {
        const store = persistence!.contextStore;
        expect(await store.load(sessionId)).toBe('old-checkpoint\n');
        await store.save(sessionId, 'first-checkpoint\n');
        await store.save(sessionId, 'latest-checkpoint\n');
        expect(await store.load(sessionId)).toBe('latest-checkpoint\n');
        expect(await persistence?.loadLegacyMessages?.()).toEqual([{ role: 'user', content: 'legacy' }]);
    });
    await chat.send(sessionId, 'new', 'new-id');
    await chat.terminal('new-id');
    expect((await chat.snapshot(sessionId)).history.map(({ user }) => user.content)).toEqual(['legacy', 'new']);
});

test('the worker archives a large message before emitting its metadata-only end', async () => {
    const directory = await historyDirectory();
    const body = '长回答'.repeat(100_000);
    const release = Promise.withResolvers<void>();
    const messageEnded = Promise.withResolvers<void>();
    try {
        const chat = await runtime(async (_input, { stream, onMessageEnd }) => {
            await stream!.send('turn_start', { type: 'turn_start' });
            await onMessageEnd!({ role: 'assistant', timestamp: 42, content: [{ type: 'text', text: body }], providerPayload: body });
            await stream!.send('message_end', {
                type: 'message_end',
                message: { role: 'assistant', timestamp: 42 },
            });
            messageEnded.resolve();
            await release.promise;
        }, directory);
        await chat.send('../session-1', '问题', 'request-1');
        await messageEnded.promise;
        const lastEvent = chat.events.at(-1);
        expect(lastEvent).toMatchObject({
            sessionId: '../session-1', requestId: 'request-1', sequence: 2,
            event: { type: 'message_end', message: { role: 'assistant', timestamp: 42 } },
        });
        expect(lastEvent).not.toHaveProperty('event.message.content');
        expect(lastEvent).not.toHaveProperty('event.message.providerPayload');
        const restarted = await runtime(async () => {}, directory);
        expect(await restarted.history('../session-1')).toMatchObject([{
            status: 'cancelled', user: { role: 'user', content: '问题' },
            turns: [{ messages: [{ role: 'assistant', content: [{ type: 'text', text: body }] }] }],
        }]);
        release.resolve();
        expect(await chat.terminal('request-1')).toMatchObject({ status: 'complete' });
        const [run] = await restarted.history('../session-1');
        expect(run.status).toBe('complete');
        expect(run.turns[0].messages[0]).not.toHaveProperty('providerPayload');
        expect(await restarted.history('session-2')).toEqual([]);
    } finally {
        release.resolve();
    }
});

test('a fresh renderer can read the partially rendered reply without duplicating its history entry', async () => {
    const release = Promise.withResolvers<void>();
    const chat = await runtime(async (_input, { stream }) => {
        await stream!.send('turn_start', { type: 'turn_start' });
        await stream!.send('message_update', {
            type: 'message_update',
            assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: '已经生成的内容' },
        });
        await release.promise;
    });
    try {
        await chat.send('session-1', '问题', 'active-request');
        const lastUpdate = await chat.waitFor((event) => 'event' in event && event.event.type === 'message_update');
        const snapshot = await chat.snapshot('session-1');
        expect(snapshot.history).toEqual([]);
        expect(snapshot.sequence).toBe(lastUpdate.sequence);
        expect(snapshot.requests).toMatchObject([{
            requestId: 'active-request',
            state: { status: 'running', messages: [{ blocks: [{ text: '已经生成的内容' }] }] },
        }]);
        expect((await chat.snapshot('session-2')).requests).toEqual([]);
    } finally {
        release.resolve();
        await chat.terminal('active-request');
    }
    expect(await chat.snapshot('session-1')).toMatchObject({ requests: [], history: [{ status: 'complete' }] });
});

test('a plain send acknowledges before completion and reuses one core per session', async () => {
    const releaseFirst = Promise.withResolvers<void>();
    const chat = await runtime(async ({ prompt }, { stream }) => {
        await stream!.send('agent_start', { type: 'agent_start', prompt });
        if (prompt === 'first') await releaseFirst.promise;
    });
    expect(isTask(chat.send)).toBe(false);
    await chat.send('session-1', 'first', 'first-id');
    await chat.waitFor((event) => event.requestId === 'first-id' && 'event' in event);
    expect(chat.events).toEqual([{ sessionId: 'session-1', requestId: 'first-id', sequence: 1, event: { type: 'agent_start', prompt: 'first' } }]);
    await chat.send('session-1', 'second', 'second-id');
    await chat.send('session-2', 'parallel', 'parallel-id');
    expect(chat.sessions.map((session) => session.id)).toEqual(['session-1', 'session-2']);
    await chat.terminal('second-id');
    expect((await chat.snapshot('session-1')).history.map(({ user }) => user.content)).toEqual(['second']);
    releaseFirst.resolve();
    await Promise.all(['first-id', 'second-id', 'parallel-id'].map(chat.terminal));
    expect(await chat.terminal('first-id')).toMatchObject({ sessionId: 'session-1', requestId: 'first-id', status: 'complete' });
    expect((await chat.history('session-1')).map(({ user }) => user.content)).toEqual(['first', 'second']);
});

test('a send racing with expiry creates one replacement', async () => {
    const chat = await runtime(async () => {});
    await chat.send('session-1', 'first', 'first-id');
    chat.sessions[0].expire();
    await Promise.all([chat.send('session-1', 'second', 'second-id'), chat.send('session-1', 'third', 'third-id')]);
    expect(chat.sessions.map((session) => session.id)).toEqual(['session-1', 'session-1']);
    await Promise.all(['first-id', 'second-id', 'third-id'].map(chat.terminal));
});

test('failure and cancellation report per-request terminal events', async () => {
    const chat = await runtime(async ({ prompt }, { signal }) => {
        if (prompt === 'failure') throw new Error('model unavailable');
        await new Promise<void>((_resolve, reject) => {
            signal!.addEventListener('abort', () => reject(signal!.reason), { once: true });
        });
    });
    await chat.send('session-1', 'failure', 'failed');
    await chat.terminal('failed');
    await chat.send('session-1', 'stop this', 'cancelled');
    await chat.abort('session-1', 'cancelled');
    await chat.terminal('cancelled');
    expect(chat.events).toEqual([
        { sessionId: 'session-1', requestId: 'failed', sequence: 1, status: 'error', error: 'model unavailable' },
        { sessionId: 'session-1', requestId: 'cancelled', sequence: 2, status: 'cancelled' },
    ]);
});
