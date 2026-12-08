import { expect, test } from 'bun:test';
import type { AgentEvent, AgentEventDelivery } from '@centlu/agent-core';
import { build } from 'esbuild';
import vm from 'node:vm';
import type { ChatRuntimeSnapshot } from '../service/chat/chatRuntime.events.ts';
import { ChatSession } from '../src/features/chat/model/session.ts';
import { eventFactory, textPart } from './chat-fixture.ts';

test.each(['thinking_summary', 'text'] as const)(
    'desktop replay deduplicates %s and resumes a stopped run with assistant text',
    async (kind) => {
        let receive: ((event: AgentEventDelivery) => void) | undefined;
        const snapshot = Promise.withResolvers<ChatRuntimeSnapshot>();
        const stopped: string[] = [];
        const sent: [string, string, string?][] = [];
        const resumed = Promise.withResolvers<void>();
        const resumeAdmission = Promise.withResolvers<void>();
        const sessionId = 'session-1';
        const event = eventFactory(sessionId);
        const runId = 'run';
        const start = event({ type: 'run.started', runId, payload: null });
        const user = event({ type: 'message.ended', runId, payload: { messageId: 'user', role: 'user', content: [textPart('问题')] } });
        const messageId = 'answer';
        const delta = event({ type: 'message.delta', runId, payload: { messageId, partIndex: 0, kind, delta: '前半段' } });
        const nextDelta = event({ type: 'message.delta', runId, payload: { messageId, partIndex: 0, kind, delta: '后半段' } });
        const usage = {
            input: 5400,
            output: 100,
            cacheRead: 500,
            cacheWrite: 0,
            totalTokens: 6000,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        };
        const savedAnswer = event({
            type: 'message.ended',
            runId: 'previous',
            payload: { messageId: 'previous-answer', role: 'assistant', content: [textPart('历史回答')], usage },
        });
        const liveUsage = { ...usage, output: 200, totalTokens: 6100 };
        const end = event({
            type: 'message.ended',
            runId,
            payload: { messageId, role: 'assistant', content: [{ kind, partIndex: 0, text: '完整回答' }], usage: liveUsage },
        });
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
                        async send(...args: [session: string, prompt: string, mode?: string]) {
                            sent.push(args);
                        },
                        resume(...args: [session: string]) {
                            expect(args).toEqual([sessionId]);
                            resumed.resolve();
                            return resumeAdmission.promise;
                        },
                        async abort(...args: [session: string]) {
                            expect(args).toEqual([sessionId]);
                            stopped.push(args[0]);
                        },
                        snapshot() {
                            expect(receive).toBeDefined();
                            return snapshot.promise;
                        },
                        async history(): Promise<AgentEvent[]> {
                            return [start, end];
                        },
                    },
                },
                events: {
                    chatRuntime: {
                        event(listener: typeof receive) {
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
        const chat = new ChatSession();
        const connection = module.exports.connectDesktopChat(chat, sessionId, () => {});
        try {
            receive!(nextDelta);
            receive!({ ...delta, sessionId: 'another-session', id: 'foreign-delta' });
            const savedRun = event({ type: 'run.started', runId: 'previous', payload: null });
            const savedEnd = event({ type: 'run.ended', runId: 'previous', payload: { status: 'succeeded' } });
            snapshot.resolve({
                history: [savedRun, savedAnswer, savedEnd, start, user],
                hasResumeContext: true,
                contextWindow: 450000,
                run: { runId, events: [start, user, delta, nextDelta] },
            });
            await connection.ready;
            expect(chat.getSnapshot()).toMatchObject({
                status: 'running',
                contextWindow: 450000,
                messages: [
                    { role: 'assistant', usage },
                    { role: 'user', blocks: [{ text: '问题' }] },
                    { role: 'assistant', blocks: [{ text: '前半段后半段' }] },
                ],
            });
            receive!(end);
            receive!(event({ type: 'message.delta', runId, payload: { messageId, partIndex: 0, kind: 'text', delta: '迟到的增量' } }));
            expect(chat.getSnapshot().messages.at(-1)).toMatchObject({ blocks: [{ text: '完整回答' }], usage: liveUsage });
            expect(sent).toEqual([]);
            expect(await connection.send('运行中插话', 'steer')).toBe(true);
            expect(sent).toEqual([[sessionId, '运行中插话', 'steer']]);
            expect(await connection.resume()).toBe(false);
            const stateBeforeStop = chat.getSnapshot();
            await connection.stop();
            expect(chat.getSnapshot()).toBe(stateBeforeStop);
            expect(stopped).toEqual([sessionId]);
            receive!(event({ type: 'run.ended', runId, payload: { status: 'cancelled' } }));
            expect(chat.getSnapshot().status).toBe('cancelled');
            expect(chat.getSnapshot().activity).toBeUndefined();
            expect(chat.getSnapshot().canResume).toBe(true);

            const continuing = connection.resume();
            await resumed.promise;
            expect(chat.getSnapshot()).toMatchObject({ status: 'running', canResume: false });
            expect(chat.getSnapshot().runs.at(-1)).toMatchObject({ resumed: true });
            expect(chat.getSnapshot().messages.filter(({ role }) => role === 'user')).toHaveLength(1);
            expect(await connection.resume()).toBe(false);
            receive!(event({ type: 'run.started', runId: 'continued', payload: null }));
            expect(chat.getSnapshot().runs.at(-1)).toMatchObject({ id: 'continued', resumed: true });
            resumeAdmission.resolve();
            expect(await continuing).toBe(true);
            await connection.stop();
            expect(stopped).toEqual([sessionId, sessionId]);
            receive!(event({ type: 'run.ended', runId: 'continued', payload: { status: 'succeeded' } }));
            expect(chat.getSnapshot()).toMatchObject({ status: 'complete', canResume: false });
        } finally {
            connection.dispose();
        }
        expect(receive).toBeUndefined();
    },
);
