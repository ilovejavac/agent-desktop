import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import type { SessionStore } from './session.model.ts';

let connection: Database | undefined;

function database(): Database {
    if (connection) return connection;

    const filename = process.env.WALI_DATABASE_PATH;
    if (!filename) throw new Error('[session] WALI_DATABASE_PATH is not configured');
    mkdirSync(path.dirname(filename), { recursive: true });

    const opened = new Database(filename);
    try {
        opened.run('PRAGMA busy_timeout = 5000');
        opened.run(`CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            storage TEXT NOT NULL
        ) STRICT`);
    } catch (error) {
        opened.close();
        throw error;
    }
    connection = opened;
    return connection;
}

export function create(session: SessionStore): SessionStore {
    const { id, title, storage } = session;
    if ([id, title, storage].some((value) => typeof value !== 'string' || !value.trim())) {
        throw new Error('[session] id, title and storage must be non-empty strings');
    }
    database().run('INSERT INTO sessions (id, title, storage) VALUES (?, ?, ?)', [id, title, storage]);
    return { id, title, storage };
}

export function list(): SessionStore[] {
    return database().query<SessionStore, []>('SELECT id, title, storage FROM sessions ORDER BY rowid DESC').all();
}

export function replaceTitle(id: string, currentTitle: string, nextTitle: string): boolean {
    return database().run('UPDATE sessions SET title = ? WHERE id = ? AND title = ?', [nextTitle, id, currentTitle]).changes > 0;
}

export function deleteSession(id: string): boolean {
    return database().run('DELETE FROM sessions WHERE id = ?', [id]).changes > 0;
}
