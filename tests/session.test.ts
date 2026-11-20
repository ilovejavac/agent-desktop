import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { SessionStore } from '../service/session/session.model.ts';

function withDatabase(run: (filename: string, directory: string) => void): void {
    const directory = mkdtempSync(path.join(tmpdir(), 'wali-session-'));
    try {
        run(path.join(directory, 'wali.sqlite3'), directory);
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
}

function callSession(filename: string, expression: string, setup = ''): unknown {
    const worker = fileURLToPath(new URL('../service/session/session.worker.ts', import.meta.url));
    const result = Bun.spawnSync(
        [process.execPath, '-e', `${setup}\nconst { default: session } = await import(${JSON.stringify(worker)}); console.log(JSON.stringify(await (${expression})));`],
        { env: { ...process.env, WALI_DATABASE_PATH: filename } },
    );
    if (!result.success) throw new Error(result.stderr.toString());
    return JSON.parse(result.stdout.toString());
}

test('starts with an empty session list', () => {
    withDatabase((filename) => {
        expect(callSession(filename, 'session.list()')).toEqual([]);
    });
});

test('persists a session across worker processes', () => {
    withDatabase((filename, directory) => {
        const session: SessionStore = {
            id: 'chat-1',
            title: "Today's session",
            storage: path.join(directory, 'chat-1.jsonl'),
        };
        expect(callSession(filename, `session.create(${JSON.stringify(session)})`)).toEqual(session);
        expect(callSession(filename, 'session.list()')).toEqual([session]);
    });
});

test('rejects a duplicate session ID without replacing the record', () => {
    withDatabase((filename, directory) => {
        const session = { id: 'chat-1', title: 'Original', storage: path.join(directory, 'chat-1.jsonl') };
        callSession(filename, `session.create(${JSON.stringify(session)})`);
        expect(() => callSession(filename, `session.create(${JSON.stringify({ ...session, title: 'Duplicate' })})`)).toThrow(
            /UNIQUE constraint failed/,
        );
        expect(callSession(filename, 'session.list()')).toEqual([session]);
    });
});

test('deletes session metadata without deleting the referenced file', () => {
    withDatabase((filename, directory) => {
        const session = { id: 'chat-1', title: 'Session', storage: path.join(directory, 'chat-1.jsonl') };
        writeFileSync(session.storage, 'saved conversation');
        callSession(filename, `session.create(${JSON.stringify(session)})`);

        expect(callSession(filename, 'session.delete("chat-1")')).toBe(true);
        expect(callSession(filename, 'session.delete("chat-1")')).toBe(false);
        expect(callSession(filename, 'session.list()')).toEqual([]);
        expect(readFileSync(session.storage, 'utf8')).toBe('saved conversation');
    });
});

test('an isolated agent replaces the provisional title without overwriting a newer title', () => {
    withDatabase((filename, directory) => {
        const originalSession = { id: 'chat-1', title: 'First message', storage: path.join(directory, 'chat-1.jsonl') };
        callSession(filename, `session.create(${JSON.stringify(originalSession)})`);

        const setup = `
            import { mock } from 'bun:test';
            import { strict as assert } from 'node:assert';
            mock.module('@wali/agent-core', () => ({
                AgentSessionService: {
                    async create({ tools, persistence, stream }) {
                        assert.deepEqual(tools, []);
                        assert.equal(persistence, undefined);
                        return {
                            async receive({ prompt }, { onMessageEnd }) {
                                assert.ok(prompt.includes('First message with details'));
                                await onMessageEnd({ role: 'user', content: prompt });
                                await onMessageEnd({ role: 'assistant', content: [
                                    { type: 'thinking', thinking: 'Do not use this' },
                                    { type: 'text', text: '  A clearer title  ' },
                                ] });
                            },
                            async close() {},
                        };
                    },
                },
            }));`;
        const request = 'session.generateTitle("chat-1", "First message", "First message with details")';
        expect(callSession(filename, request, setup)).toBe(true);
        expect(callSession(filename, request, setup)).toBe(false);
        expect(callSession(filename, 'session.list()')).toEqual([{ ...originalSession, title: 'A clearer title' }]);
    });
});
