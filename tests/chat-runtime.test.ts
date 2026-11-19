import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import vm from 'node:vm';
import { isTask } from '../electron/thread/contract.ts';
import type { AgentInput, AgentReceiveOptions, CreateAgentSessionOptions } from '@wali/agent-core';
import type { Events } from '../service/chat/chatRuntime.events.ts';

async function runtime(receive: (input: AgentInput, options: AgentReceiveOptions) => Promise<void>) {
    const bundle = await build({
        entryPoints: ['service/chat/chatRuntime.worker.ts'],
        bundle: true,
        write: false,
        platform: 'node',
        format: 'cjs',
        external: ['@wali/agent-core', '~/electron/service.ts'],
        logLevel: 'silent',
    });
    const events: Events['event'][] = [];
    const sessions: FakeSession[] = [];
    class FakeSession {
        closed = false;
        closedPromise = Promise.withResolvers<void>();
        constructor(readonly id: string) {}
        static async create(options: CreateAgentSessionOptions) {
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
    vm.runInNewContext(bundle.outputFiles[0].text, {
        module,
        exports: module.exports,
        AbortController,
        Error,
        require(id: string) {
            if (id === '@wali/agent-core') return { AgentSessionService: FakeSession };
            if (id === '~/electron/service.ts')
                return { emit: { chatRuntime: { event: async (event: Events['event']) => events.push(event) } } };
            return require(id);
        },
    });
    return { ...module.exports.default, events, sessions };
}

test('a plain send acknowledges before completion and reuses one core per session', async () => {
    const releaseFirst = Promise.withResolvers<void>();
    const chat = await runtime(async ({ prompt }, { stream }) => {
        await stream!.send('agent_start', { type: 'agent_start', prompt });
        if (prompt === 'first') await releaseFirst.promise;
    });
    expect(isTask(chat.send)).toBe(false);
    await chat.send('session-1', 'first', 'first-id');
    expect(chat.events).toEqual([{ sessionId: 'session-1', requestId: 'first-id', event: { type: 'agent_start', prompt: 'first' } }]);
    await chat.send('session-1', 'second', 'second-id');
    await chat.send('session-2', 'parallel', 'parallel-id');
    expect(chat.sessions.map((session) => session.id)).toEqual(['session-1', 'session-2']);
    releaseFirst.resolve();
    await Bun.sleep(0);
    expect(chat.events).toContainEqual({ sessionId: 'session-1', requestId: 'first-id', status: 'complete' });
});

test('a send racing with expiry creates one replacement', async () => {
    const chat = await runtime(async () => {});
    await chat.send('session-1', 'first');
    chat.sessions[0].expire();
    await Promise.all([chat.send('session-1', 'second'), chat.send('session-1', 'third')]);
    expect(chat.sessions.map((session) => session.id)).toEqual(['session-1', 'session-1']);
});

test('failure and cancellation report per-request terminal events', async () => {
    const chat = await runtime(async ({ prompt }, { signal }) => {
        if (prompt === 'failure') throw new Error('model unavailable');
        await new Promise<void>((_resolve, reject) => {
            signal!.addEventListener('abort', () => reject(signal!.reason), { once: true });
        });
    });
    await chat.send('session-1', 'failure', 'failed');
    await chat.send('session-1', 'stop this', 'cancelled');
    await chat.abort('session-1', 'cancelled');
    await Bun.sleep(0);
    expect(chat.events).toEqual([
        { sessionId: 'session-1', requestId: 'failed', status: 'error', error: 'model unavailable' },
        { sessionId: 'session-1', requestId: 'cancelled', status: 'cancelled' },
    ]);
});
