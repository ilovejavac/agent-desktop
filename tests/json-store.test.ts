import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { test } from 'node:test';

import { JsonStore } from '../electron/json-store.ts';
import { storage } from '../electron/storage.ts';

interface ProjectData {
    theme: string;
    projects: { id: string; name: string }[];
}

test('lowdb store keeps defaults, updates and reloads from disk', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-json-store-'));
    const filename = path.join(directory, 'project.json');

    try {
        const store = new JsonStore<ProjectData>(filename, { theme: 'light', projects: [] });
        assert.deepEqual(await store.read(), { theme: 'light', projects: [] });

        await store.update((data) => {
            data.theme = 'dark';
            data.projects.push({ id: 'p1', name: 'wali' });
        });
        assert.equal(fs.existsSync(filename), true);
        assert.equal(JSON.parse(fs.readFileSync(filename, 'utf8')).theme, 'dark');

        const reopened = new JsonStore<ProjectData>(filename, { theme: 'light', projects: [] });
        assert.deepEqual(await reopened.read(), { theme: 'dark', projects: [{ id: 'p1', name: 'wali' }] });

        await reopened.write({ theme: 'light', projects: [] });
        assert.deepEqual(await reopened.reload(), { theme: 'light', projects: [] });
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('storage.file defaults use the configured directory and cache by absolute path', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-json-client-'));
    const previous = process.env.WALI_JSON_DATA_DIR;
    process.env.WALI_JSON_DATA_DIR = directory;

    try {
        const first = storage.file('project.json').defaults<{ count: number }>({ count: 0 });
        const second = storage.file('project.json').defaults<{ count: number }>({ count: 99 });
        assert.equal(first, second);
        assert.equal(first.path, path.join(directory, 'project.json'));

        await first.update((data) => {
            data.count = 1;
        });
        assert.equal((await storage.file('project.json').defaults<{ count: number }>({ count: 0 }).read()).count, 1);
        assert.throws(() => storage.file('project.jsonl').defaults({}), /只支持 \.json/);
        assert.throws(() => storage.file(''), /filename 不能为空/);
    } finally {
        if (previous === undefined) delete process.env.WALI_JSON_DATA_DIR;
        else process.env.WALI_JSON_DATA_DIR = previous;
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('storage.file writes and appends JSONL records', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-jsonl-'));
    const filename = path.join(directory, 'session', 'run.jsonl');

    try {
        const file = storage.file(filename);
        assert.equal(file.path(), filename);
        await file.write([
            { role: 'user', text: 'hello' },
            { role: 'assistant', text: 'hi' },
        ]);
        assert.deepEqual(await file.read(), [
            { role: 'user', text: 'hello' },
            { role: 'assistant', text: 'hi' },
        ]);

        await file.append({ role: 'user', text: 'next' });
        assert.deepEqual(await file.read(), [
            { role: 'user', text: 'hello' },
            { role: 'assistant', text: 'hi' },
            { role: 'user', text: 'next' },
        ]);
        assert.equal(await file.exists(), true);
        assert.equal(await file.delete(), true);
        assert.equal(await file.delete(), false);
        assert.equal(await file.exists(), false);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('storage.file resolves relative and home paths', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-json-path-'));
    const previous = process.env.WALI_JSON_DATA_DIR;
    process.env.WALI_JSON_DATA_DIR = directory;

    try {
        assert.equal(storage.file('temp/report.json').path(), path.join(directory, 'temp', 'report.json'));
        assert.equal(
            storage.file('~/.wali/session/2026/11/03/run.jsonl').path(),
            path.join(os.homedir(), '.wali/session/2026/11/03/run.jsonl'),
        );
    } finally {
        if (previous === undefined) delete process.env.WALI_JSON_DATA_DIR;
        else process.env.WALI_JSON_DATA_DIR = previous;
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('storage.file defaultsSync uses LowSync', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-json-sync-'));
    const previous = process.env.WALI_JSON_DATA_DIR;
    process.env.WALI_JSON_DATA_DIR = directory;

    try {
        const store = storage.file('sync.json').defaultsSync<{ count: number }>({ count: 0 });
        assert.equal(store.read().count, 0);
        store.update((data) => {
            data.count = 1;
        });
        assert.equal(JSON.parse(fs.readFileSync(store.path, 'utf8')).count, 1);
        assert.equal(store.data.count, 1);
        assert.equal(storage.file('sync.json').defaultsSync<{ count: number }>({ count: 0 }), store);

        store.write({ count: 2 });
        assert.equal(store.reload().count, 2);
    } finally {
        if (previous === undefined) delete process.env.WALI_JSON_DATA_DIR;
        else process.env.WALI_JSON_DATA_DIR = previous;
        fs.rmSync(directory, { recursive: true, force: true });
    }
});
