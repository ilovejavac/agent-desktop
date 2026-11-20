import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import type { SessionStore } from './session.model.ts';
import { newSessionFile } from './session-paths.ts';

let connection: Database | undefined;

function database(): Database {
    if (connection) return connection;

    const filename = process.env.WALI_DATABASE_PATH;
    if (!filename) throw new Error('[session] WALI_DATABASE_PATH is not configured');
    mkdirSync(path.dirname(filename), { recursive: true });

    const opened = new Database(filename);
    try {
        opened.run('PRAGMA busy_timeout = 5000');
        opened.transaction(() => {
            opened.run(`CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                storage TEXT NOT NULL,
                requestid TEXT
            ) STRICT`);
            const columns = opened.query<{ name: string }, []>('PRAGMA table_info(sessions)').all();
            if (!columns.some(({ name }) => name === 'requestid')) opened.run('ALTER TABLE sessions ADD COLUMN requestid TEXT');
        }).immediate();
    } catch (error) {
        opened.close();
        throw error;
    }
    connection = opened;
    return connection;
}

type SessionInput = Pick<SessionStore, 'id' | 'title'>;

function sessionRecord({ id, title }: SessionInput): SessionStore {
    if ([id, title].some((value) => typeof value !== 'string' || !value.trim())) {
        throw new Error('[session] id and title must be non-empty strings');
    }
    return { id, title, storage: newSessionFile(id), requestid: null };
}

export function create(input: SessionInput): SessionStore {
    const session = sessionRecord(input);
    database().run('INSERT INTO sessions (id, title, storage) VALUES (?, ?, ?)', [session.id, session.title, session.storage]);
    return session;
}

export function getSession(id: string): SessionStore | null {
    return database().query<SessionStore, [string]>('SELECT id, title, storage, requestid FROM sessions WHERE id = ?').get(id);
}

export function ensureSession(id: string, title: string): SessionStore {
    const existing = getSession(id);
    if (existing) return existing;
    const session = sessionRecord({ id, title });
    const inserted = database().run('INSERT INTO sessions (id, title, storage) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING',
        [session.id, session.title, session.storage]);
    return inserted.changes > 0 ? session : getSession(id)!;
}

export function updateCompactionRequest(id: string, storage: string, requestid: string): boolean {
    return database().run('UPDATE sessions SET requestid = ? WHERE id = ? AND storage = ?', [requestid, id, storage]).changes > 0;
}

export function list(): SessionStore[] {
    return database().query<SessionStore, []>('SELECT id, title, storage, requestid FROM sessions ORDER BY rowid DESC').all();
}

export function replaceTitle(id: string, currentTitle: string, nextTitle: string): boolean {
    return database().run('UPDATE sessions SET title = ? WHERE id = ? AND title = ?', [nextTitle, id, currentTitle]).changes > 0;
}

export function deleteSession(id: string): boolean {
    return database().run('DELETE FROM sessions WHERE id = ?', [id]).changes > 0;
}
