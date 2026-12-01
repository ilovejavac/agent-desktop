import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import { Worker } from 'node:worker_threads';
import { deserialize } from 'node:v8';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Scheduler } from '../../electron/thread/pool.ts';
import { ipcModulesPlugin } from '../../scripts/electron/ipc-plugin.ts';

test('one worker runs two tasks concurrently and cancels them independently', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-concurrency-'));
    const entry = path.join(directory, 'thread-worker.cjs');
    await build({
        entryPoints: ['electron/thread/worker.ts'],
        outfile: entry,
        bundle: true,
        format: 'cjs',
        platform: 'node',
        external: ['@centlu/agent-core'],
        alias: { '~': process.cwd() },
        logLevel: 'silent',
        plugins: [ipcModulesPlugin()],
    });
    const received = new Map<string, number[]>();
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        (message, reply) => {
            if (message.kind !== 'task-event') return;
            const list = received.get(message.jobId) ?? [];
            list.push(deserialize(message.data).payload.index);
            received.set(message.jobId, list);
            reply?.({ kind: 'emit-ack', sequence: message.sequence });
        },
        { maxWorkers: 1, concurrency: 2, queueWaitMs: 1000, shutdownMs: 100 },
    );
    try {
        await scheduler.initialize();
        const first = scheduler.submit('produce', ['first', 100], { jobId: 'first', started() {} }).catch((error) => error.code);
        const second = scheduler.submit('produce', ['second', 5], { jobId: 'second', started() {} });
        expect(scheduler.stats()).toEqual({ workers: 1, active: 2, queued: 0 });

        await new Promise((resolve) => setTimeout(resolve, 80));
        scheduler.cancel('first');
        expect(await second).toBe(5);
        expect(await first).toBe('ABORT_ERR');
        expect(received.get('second')).toEqual([0, 1, 2, 3, 4]);
        expect(received.get('first')?.length ?? 0).toBeLessThan(100);
    } finally {
        await scheduler.shutdown();
        fs.rmSync(directory, { recursive: true, force: true });
    }
}, 5000);

test('8 个并发 task 挤在 2 个 worker 上，各自的事件不会串', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-isolation-'));
    const entry = path.join(directory, 'thread-worker.cjs');
    await build({
        entryPoints: ['electron/thread/worker.ts'],
        outfile: entry,
        bundle: true,
        format: 'cjs',
        platform: 'node',
        external: ['@centlu/agent-core'],
        alias: { '~': process.cwd() },
        logLevel: 'silent',
        plugins: [ipcModulesPlugin()],
    });
    const received = new Map<string, Array<{ index: number; text: string }>>();
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        (message, reply) => {
            if (message.kind !== 'task-event') return;
            if (message.channel === 'automation:item:events') {
                const list = received.get(message.jobId) ?? [];
                list.push(deserialize(message.data).payload);
                received.set(message.jobId, list);
            }
            reply?.({ kind: 'emit-ack', sequence: message.sequence });
        },
        { minWorkers: 2, maxWorkers: 2, tasksPerWorker: 4, reservedForTasks: 0, reservedForPlain: 0, queueWaitMs: 20_000, shutdownMs: 200 },
    );
    try {
        await scheduler.initialize();
        const tags = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
        const jobs = tags.map((tag) => scheduler.submit('produce', [tag, 8], { jobId: `job-${tag}`, group: 'automation', started() {} }));
        // 8 个 task 只占 2 个 worker（每 worker 4 个）
        expect(scheduler.stats()).toMatchObject({ workers: 2, active: 8, queued: 0 });

        await Promise.all(jobs);
        for (const tag of tags) {
            const list = received.get(`job-${tag}`) ?? [];
            expect(list).toHaveLength(8);
            expect(list.map((item) => item.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
            expect(list.every((item) => item.text === `${tag} · ${item.index}`)).toBe(true);
        }
    } finally {
        await scheduler.shutdown();
        fs.rmSync(directory, { recursive: true, force: true });
    }
}, 20_000);
