import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
        { env: { ...process.env, WALI_DATABASE_PATH: filename, WALI_JSON_DATA_DIR: path.dirname(filename) } },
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
        const session = callSession(filename, 'session.create({ id: "chat-1", title: "Today" })',
            'Date = class extends Date { constructor() { super(2026, 10, 5); } };') as SessionStore;
        expect(path.dirname(session.storage)).toBe(path.join(directory, 'sessions', '2026', '11', '05'));
        expect(session.requestid).toBeNull();
        expect(callSession(filename, 'session.list()')).toEqual([session]);
    });
});

test('adds a nullable compaction request ID to existing session records', () => {
    withDatabase((filename, directory) => {
        const legacy = { id: 'chat-1', title: 'Legacy', storage: path.join(directory, 'chat-history', 'legacy.jsonl') };
        const db = new Database(filename);
        db.run('CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT NOT NULL, storage TEXT NOT NULL) STRICT');
        db.run('INSERT INTO sessions VALUES (?, ?, ?)', [legacy.id, legacy.title, legacy.storage]);
        db.close();

        expect(callSession(filename, 'session.list()')).toEqual([{ ...legacy, requestid: null }]);
    });
});

test('rejects a duplicate session ID without replacing the record', () => {
    withDatabase((filename) => {
        const session = callSession(filename, 'session.create({ id: "chat-1", title: "Original" })') as SessionStore;
        expect(() => callSession(filename, `session.create(${JSON.stringify({ ...session, title: 'Duplicate' })})`)).toThrow(
            /UNIQUE constraint failed/,
        );
        expect(callSession(filename, 'session.list()')).toEqual([session]);
    });
});

test('deletes session metadata without deleting the referenced file', () => {
    withDatabase((filename, directory) => {
        const session = callSession(filename, 'session.create({ id: "chat-1", title: "Session" })') as SessionStore;
        expect(session.storage.startsWith(path.join(directory, 'sessions') + path.sep)).toBe(true);
        mkdirSync(path.dirname(session.storage), { recursive: true });
        writeFileSync(session.storage, 'saved conversation');

        expect(callSession(filename, 'session.delete("chat-1")')).toBe(true);
        expect(callSession(filename, 'session.delete("chat-1")')).toBe(false);
        expect(callSession(filename, 'session.list()')).toEqual([]);
        expect(readFileSync(session.storage, 'utf8')).toBe('saved conversation');
    });
});

test('an isolated agent replaces the provisional title without overwriting a newer title', () => {
    withDatabase((filename) => {
        const originalSession = callSession(filename, 'session.create({ id: "chat-1", title: "First message" })') as SessionStore;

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
