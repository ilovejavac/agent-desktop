import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { AppDatabase } from '../electron/database.ts';
import { DatabasePool } from '../electron/database-client.ts';

test('runs migrations and persists JSON settings across connections', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-database-'));
    const filename = path.join(directory, 'wali.sqlite3');

    try {
        const first = new AppDatabase(filename);
        assert.equal(first.info().path, path.resolve(filename));
        assert.equal(first.info().schemaVersion, 1);
        assert.equal(first.getSetting('theme'), null);

        first.setSetting('theme', { mode: 'dark', accent: '#ffffff' });
        first.setSetting('count', 3);
        assert.deepEqual(first.getSetting('theme'), { mode: 'dark', accent: '#ffffff' });
        assert.deepEqual(
            first.listSettings().map((setting) => setting.key),
            ['count', 'theme'],
        );
        assert.equal(first.deleteSetting('count'), true);
        assert.equal(first.deleteSetting('count'), false);
        first.close();
        first.close();

        const second = new AppDatabase(filename);
        assert.equal(second.info().schemaVersion, 1);
        assert.deepEqual(second.getSetting('theme'), { mode: 'dark', accent: '#ffffff' });
        assert.deepEqual(
            second.listSettings().map((setting) => setting.key),
            ['theme'],
        );
        second.close();
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('rejects invalid keys and non-JSON values', () => {
    const database = new AppDatabase(':memory:');
    try {
        assert.throws(() => database.setSetting('', 1), /\[database\]/);
        assert.throws(() => database.getSetting('x'.repeat(201)), /\[database\]/);
        assert.throws(() => database.setSetting('bigint', 1n as never), /JSON/);
    } finally {
        database.close();
    }
});

test('each service owns its migrations, queries and transaction', () => {
    const database = new AppDatabase(':memory:');
    const projectMigrations = [
        `CREATE TABLE project_items (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            created_at INTEGER NOT NULL
        ) STRICT;`,
    ];
    const skillMigrations = [
        `CREATE TABLE skill_items (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL
        ) STRICT;`,
    ];

    try {
        database.migrate('project', projectMigrations);
        database.migrate('project', projectMigrations);
        database.migrate('skills', skillMigrations);

        database.run('INSERT INTO project_items (id, name, created_at) VALUES (?, ?, ?)', 'p1', 'wali', Date.now());
        database.run('INSERT INTO skill_items (id, name) VALUES (?, ?)', 's1', 'review');

        assert.equal(database.get<{ name: string }>('SELECT name FROM project_items WHERE id = ?', 'p1')?.name, 'wali');
        assert.equal(database.all<{ id: string }>('SELECT id FROM skill_items ORDER BY id')[0]?.id, 's1');

        assert.throws(() => {
            database.transaction(() => {
                database.run('INSERT INTO skill_items (id, name) VALUES (?, ?)', 's2', 'rollback');
                throw new Error('rollback');
            });
        }, /rollback/);
        assert.equal(database.get<{ count: number }>('SELECT COUNT(*) AS count FROM skill_items')?.count, 1);

        assert.throws(() => database.migrate('project', []), /高于当前代码支持的/);
        assert.throws(() => database.migrate('Project', projectMigrations), /命名空间不合法/);
    } finally {
        database.close();
    }
});

test('database client opens the path configured for the current process', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-database-client-'));
    const filename = path.join(directory, 'wali.sqlite3');
    const previous = process.env.WALI_DATABASE_PATH;
    process.env.WALI_DATABASE_PATH = filename;

    try {
        const { closeDatabase, db } = await import('../electron/database-client.ts');
        assert.deepEqual(db.stats(), { size: 0, idle: 0, borrowed: 0, min: 7, max: 10 });
        assert.equal(db.info().path, path.resolve(filename));
        assert.deepEqual(db.stats(), { size: 7, idle: 7, borrowed: 0, min: 7, max: 10 });
        db.migrate('project', [
            `CREATE TABLE project_items (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL
            ) STRICT;`,
        ]);
        closeDatabase();
    } finally {
        if (previous === undefined) delete process.env.WALI_DATABASE_PATH;
        else process.env.WALI_DATABASE_PATH = previous;
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('database pool defaults to seven connections and caps at ten', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-database-pool-'));
    const filename = path.join(directory, 'wali.sqlite3');
    const pool = new DatabasePool(() => new AppDatabase(filename), { min: 7, max: 10 });

    try {
        assert.deepEqual(pool.stats(), { size: 0, idle: 0, borrowed: 0, min: 7, max: 10 });
        pool.withConnection((connection) => connection.info());
        assert.deepEqual(pool.stats(), { size: 7, idle: 7, borrowed: 0, min: 7, max: 10 });

        const lease = (depth: number): void => {
            pool.withConnection(() => {
                if (depth < 10) {
                    lease(depth + 1);
                } else {
                    assert.throws(() => pool.withConnection(() => undefined), /连接池已耗尽/);
                }
            });
        };
        lease(1);
        assert.deepEqual(pool.stats(), { size: 10, idle: 10, borrowed: 0, min: 7, max: 10 });
    } finally {
        pool.close();
        fs.rmSync(directory, { recursive: true, force: true });
    }
});
