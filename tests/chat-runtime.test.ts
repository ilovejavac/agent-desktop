import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { build } from 'esbuild';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import * as agentCore from '@centlu/agent-core';
import type { AgentCore, AgentEvent, AgentEventDelivery } from '@centlu/agent-core';
import {
    createAgentLifeFromPersistence,
    createFilePersistence,
    createMemoryPersistence,
    createSessionStoreFromPersistence,
} from '../node_modules/@centlu/agent-core/src/agent/store/index.ts';
import { SessionManager } from '../node_modules/@centlu/agent-core/src/session-manager.ts';
import { chatFixtureProfile, chatOptions, eventFactory, textPart } from './chat-fixture.ts';

test('worker exposes saved history to Core for both resume and new prompts after a restart', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wali-chat-runtime-'));
    const deliveries: AgentEventDelivery[] = [];
    let started = Promise.withResolvers<void>();
    let ended = Promise.withResolvers<void>();
    let resumed = Promise.withResolvers<void>();
    let resumeEnded = Promise.withResolvers<void>();
    const terminalWriteStarted = Promise.withResolvers<void>();
    const allowTerminalWrite = Promise.withResolvers<void>();
    const terminalWritten = Promise.withResolvers<void>();
    const databasePath = join(directory, 'wali.sqlite3');
    const options = { env: { WALI_JSON_DATA_DIR: directory, WALI_DATABASE_PATH: databasePath }, cwd: process.cwd };
    const modelDatabase = new Database(databasePath);
    modelDatabase.run(`CREATE TABLE model_profiles (
        model_id TEXT PRIMARY KEY,
        config TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    ) STRICT`);
    modelDatabase.run(`CREATE TABLE model_preferences (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    ) STRICT`);
    const now = Date.now();
    modelDatabase.run('INSERT INTO model_profiles (model_id, config, created_at, updated_at) VALUES (?, ?, ?, ?)', [
        chatFixtureProfile.modelId,
        JSON.stringify(chatFixtureProfile),
        now,
        now,
    ]);
    modelDatabase.close();
    let sessionManager: SessionManager | undefined;
    let runId = 'agent-run';
    let resumeRunId = 'resumed-run';
    const sessionId = 'session-one';
    const answer = '流式内容'.repeat(150);
    let outputKind: 'thinking_summary' | 'text' = 'thinking_summary';
    let activeRunId = runId;
    let agentsCreated = 0;
    const historyDirectories: string[] = [];
    let interrupts = 0;
    let historyLoadedByCore: AgentEvent[] = [];
    const event = eventFactory(sessionId);
    try {
        const bundle = await build({
            entryPoints: ['service/chat/chatRuntime.worker.ts'],
            bundle: true,
            write: false,
            platform: 'node',
            format: 'cjs',
            external: ['@centlu/agent-core', '~/electron/service.ts', 'bun:sqlite'],
        });
        const runtimeDependencies = {
            process: options,
            require(id: string) {
                if (id === 'node:process') return options;
                if (id === '~/electron/service.ts')
                    return {
                        emit: {
                            chatRuntime: {
                                async event(delivery: AgentEventDelivery) {
                                    deliveries.push(delivery);
                                    if (delivery.type === 'message.delta') started.resolve();
                                    if (delivery.runId === resumeRunId) {
                                        if (delivery.type === 'run.started') resumed.resolve();
                                        if (delivery.type === 'run.ended') resumeEnded.resolve();
                                    } else if (delivery.type === 'run.ended') ended.resolve();
                                },
                                async activity() {},
                            },
                        },
                    };
                if (id === '@centlu/agent-core')
                    return {
                        ...agentCore,
                        createManagerBuilder(directory: string) {
                            historyDirectories.push(directory);
                            const builder = {
                                prompt() {
                                    return builder;
                                },
                                build() {
                                    const store = createSessionStoreFromPersistence(createFilePersistence(directory));
                                    const delayTerminalWrite = async (write: () => Promise<void>, event: AgentEvent) => {
                                        if (event.type === 'run.ended' && event.runId === 'agent-run') {
                                            terminalWriteStarted.resolve();
                                            await allowTerminalWrite.promise;
                                            await write();
                                            terminalWritten.resolve();
                                            return;
                                        }
                                        await write();
                                    };
                                    const appendHistory = store.append_history_to_store.bind(store);
                                    store.append_history_to_store = (key, event) =>
                                        delayTerminalWrite(() => appendHistory(key, event), event);
                                    const appendHistoryFenced = store.appendHistoryFenced.bind(store);
                                    store.appendHistoryFenced = (key, event, fencingToken) =>
                                        delayTerminalWrite(() => appendHistoryFenced(key, event, fencingToken), event);

                                    sessionManager = new SessionManager(
                                        store,
                                        createAgentLifeFromPersistence(createMemoryPersistence()),
                                        async (id, agentOptions) => {
                                            expect(agentOptions).toEqual(chatOptions);
                                            agentsCreated++;
                                            historyLoadedByCore = await store.load_history_from_store(id);
                                            let publish: (event: AgentEvent) => void;
                                            const core: AgentCore = {
                                                subscribe(subscriber) {
                                                    publish = subscriber;
                                                    return () => {};
                                                },
                                                async handleInput(operation) {
                                                    if (operation.kind === 'user-input') {
                                                        activeRunId = runId;
                                                        publish(event({ type: 'run.started', runId, payload: null }));
                                                        publish(
                                                            event({
                                                                type: 'message.ended',
                                                                runId,
                                                                payload: {
                                                                    role: 'user',
                                                                    messageId: 'user',
                                                                    content: [textPart(operation.prompt)],
                                                                },
                                                            }),
                                                        );
                                                        publish(
                                                            event({
                                                                type: 'message.delta',
                                                                runId,
                                                                payload: {
                                                                    messageId: 'answer',
                                                                    kind: outputKind,
                                                                    partIndex: 0,
                                                                    delta: answer,
                                                                },
                                                            }),
                                                        );
                                                    } else if (operation.kind === 'user-interrupt') {
                                                        interrupts++;
                                                        const content =
                                                            activeRunId === runId ? [{ kind: outputKind, partIndex: 0, text: answer }] : [];
                                                        publish(
                                                            event({
                                                                type: 'message.ended',
                                                                runId: activeRunId,
                                                                payload: { role: 'assistant', messageId: 'answer', content },
                                                            }),
                                                        );
                                                        publish(
                                                            event({
                                                                type: 'turn.ended',
                                                                runId: activeRunId,
                                                                payload: { turnId: 'last-turn', status: 'cancelled' },
                                                            }),
                                                        );
                                                        publish(
                                                            event({
                                                                type: 'run.ended',
                                                                runId: activeRunId,
                                                                payload: { status: 'cancelled' },
                                                            }),
                                                        );
                                                    } else if (operation.kind === 'user-resume') {
                                                        activeRunId = resumeRunId;
                                                        publish(event({ type: 'run.started', runId: activeRunId, payload: null }));
                                                    }
                                                },
                                                startHeartbeat() {},
                                                async waitForEnd() {},
                                                async dispose() {},
                                            };
                                            return core;
                                        },
                                    );
                                    return sessionManager;
                                },
                            };
                            return builder;
                        },
                    };
                return require(id);
            },
        };
        const launchWorker = () => {
            const module = { exports: {} as typeof import('../service/chat/chatRuntime.worker.ts') };
            vm.runInNewContext(bundle.outputFiles[0].text, { ...runtimeDependencies, module, exports: module.exports });
            return module.exports.default;
        };
        const chat = launchWorker();
        const sessionDirectory = join(directory, 'sessions');
        expect(historyDirectories).toEqual([sessionDirectory]);
        await expect(chat.send('session/one', '问题')).rejects.toThrow('INVALID_SESSION_ID');
        await expect(chat.history('session/one')).rejects.toThrow('INVALID_SESSION_ID');
        expect(await chat.snapshot(sessionId)).toEqual({
            history: [],
            hasResumeContext: false,
            contextWindow: chatOptions.setting.contextWindow,
        });
        await chat.send(sessionId, '问题');
        await started.promise;
        expect(historyLoadedByCore).toEqual([]);
        expect((await chat.activity()).sessionIds).toEqual([sessionId]);
        const running = (await chat.snapshot(sessionId)).run;
        expect(running?.runId).toBe(runId);
        expect(running?.events.some((event) => event.type === 'message.delta' && answer.startsWith(event.payload.delta))).toBe(true);
        const stopStartedAt = performance.now();
        await chat.abort(sessionId);
        await terminalWriteStarted.promise;
        await ended.promise;
        expect(interrupts).toBe(1);
        expect(performance.now() - stopStartedAt).toBeLessThan(1000);

        expect(deliveries.find((event) => event.type === 'message.ended' && event.payload.role === 'assistant')?.payload).toEqual({
            role: 'assistant',
            messageId: 'answer',
            content: [{ kind: outputKind, partIndex: 0, text: answer }],
        });
        expect(deliveries.at(-1)).toMatchObject({ sessionId, runId, type: 'run.ended', payload: { status: 'cancelled' } });
        expect((await sessionManager!.getActiveSessions()).map((session) => session.sessionId)).toEqual([sessionId]);
        expect((await chat.activity()).sessionIds).toEqual([]);
        expect((await chat.history(sessionId)).some((event) => event.type === 'run.ended')).toBe(false);
        allowTerminalWrite.resolve();
        await terminalWritten.promise;
        const { history, run, hasResumeContext } = await chat.snapshot(sessionId);
        expect(run).toBeUndefined();
        expect(hasResumeContext).toBe(true);
        expect(history.map(({ type }) => type)).toEqual(['run.started', 'message.ended', 'message.ended', 'turn.ended', 'run.ended']);
        expect(history[2].payload).toEqual({
            role: 'assistant',
            messageId: 'answer',
            content: [{ kind: 'thinking_summary', partIndex: 0, text: answer }],
        });
        expect(await readdir(sessionDirectory)).toContain(`rollout-${sessionId}.jsonl`);
        expect(await chat.history('other-session')).toEqual([]);

        await chat.resume(sessionId);
        await resumed.promise;
        expect(agentsCreated).toBeGreaterThan(1);
        expect(historyLoadedByCore).toContainEqual(
            expect.objectContaining({
                type: 'message.ended',
                payload: expect.objectContaining({ role: 'user' }),
            }),
        );
        expect((await chat.activity()).sessionIds).toEqual([sessionId]);
        expect((await chat.snapshot(sessionId)).run?.events[0]).toMatchObject({ type: 'run.started', runId: resumeRunId });
        await chat.abort(sessionId);
        await resumeEnded.promise;
        expect((await chat.activity()).sessionIds).toEqual([]);
        await sessionManager?.close(sessionId);
        const historyBeforeRestart = await chat.history(sessionId);
        expect(historyDirectories).toEqual([sessionDirectory]);
        expect(historyBeforeRestart.filter((event) => event.type === 'message.ended' && event.payload.role === 'user')).toHaveLength(1);
        expect(historyBeforeRestart.find((event) => event.type === 'run.started' && event.runId === resumeRunId)?.resumed).toBeUndefined();
        expect(deliveries.filter((event) => event.type === 'run.started').map((event) => event.runId)).toEqual([runId, resumeRunId]);

        resumed = Promise.withResolvers<void>();
        resumeEnded = Promise.withResolvers<void>();
        resumeRunId = 'resumed-after-restart';
        const restarted = launchWorker();
        const restored = await restarted.snapshot(sessionId);
        expect(restored.history).toEqual(historyBeforeRestart);
        expect(restored.hasResumeContext).toBe(true);
        expect(restored.run).toBeUndefined();
        expect(restored.history.at(-2)).toMatchObject({ type: 'turn.ended', payload: { status: 'cancelled' } });
        expect(agentsCreated).toBeGreaterThan(3);
        const agentsBeforeResumeAfterRestart = agentsCreated;
        await restarted.resume(sessionId);
        await resumed.promise;
        expect(agentsCreated).toBeGreaterThan(agentsBeforeResumeAfterRestart);
        expect(historyLoadedByCore).toEqual(restored.history);
        await restarted.abort(sessionId);
        await resumeEnded.promise;
        await sessionManager?.close(sessionId);
        const historyBeforeFollowup = await restarted.history(sessionId);

        started = Promise.withResolvers<void>();
        ended = Promise.withResolvers<void>();
        runId = 'followup-after-restart';
        outputKind = 'text';
        const followup = launchWorker();
        const agentsBeforeFollowup = agentsCreated;
        await followup.send(sessionId, '后续提问');
        await started.promise;
        expect(agentsCreated).toBeGreaterThan(agentsBeforeFollowup);
        expect(historyLoadedByCore).toEqual(historyBeforeFollowup);
        await followup.abort(sessionId);
        await ended.promise;
        await sessionManager?.close(sessionId);
        const finalHistory = await followup.history(sessionId);
        expect(finalHistory.find((event) => event.type === 'run.started' && event.runId === runId)?.resumed).toBeUndefined();
        const userMessages = finalHistory.flatMap((event) =>
            event.type === 'message.ended' && event.payload.role === 'user' ? [event.payload.content] : [],
        );
        expect(userMessages).toEqual([[textPart('问题')], [textPart('后续提问')]]);
    } finally {
        allowTerminalWrite.resolve();
        await sessionManager?.close(sessionId);
        await rm(directory, { recursive: true, force: true });
    }
});
