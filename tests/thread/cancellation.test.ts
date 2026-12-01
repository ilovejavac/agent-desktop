import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import { Worker } from 'node:worker_threads';
import { deserialize } from 'node:v8';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Scheduler } from '../../electron/thread/pool.ts';
import { TaskStream } from '../../electron/thread/task-stream.ts';
import { ipcModulesPlugin, registerServiceResolver } from '../../scripts/electron/ipc-plugin.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
test('real automation task: concurrent workers isolate streams; control cancels owning worker', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-task-'));
    const entry = path.join(directory, 'thread-worker.cjs');
    await build({
        entryPoints: ['electron/thread/worker.ts'],
        outfile: entry,
        bundle: true,
        format: 'cjs',
        platform: 'node',
        alias: { '~': process.cwd() },
        logLevel: 'silent',
        external: ['@centlu/agent-core'],
        plugins: [ipcModulesPlugin()],
    });
    const received = new Map<string, number[]>();
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        (message, reply) => {
            if (message.kind === 'task-event') {
                const list = received.get(message.jobId) ?? [];
                list.push(deserialize(message.data).payload.index);
                received.set(message.jobId, list);
                reply?.({ kind: 'emit-ack', sequence: message.sequence });
            }
        },
        { maxWorkers: 2, queueWaitMs: 1000, shutdownMs: 100 },
    );
    try {
        expect(await scheduler.initialize()).toContain('produce');
        const first = scheduler.submit('produce', ['first', 100], { jobId: 'first', started() {} }).catch((e) => e.code);
        const second = scheduler.submit('produce', ['second', 5], { jobId: 'second', started() {} });
        await sleep(80);
        expect(scheduler.stats().active).toBe(2);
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

test('cancellation during asynchronous worker module loading is not lost', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-worker-loading-'));
    const entry = path.join(directory, 'thread-worker.cjs');
    await build({
        entryPoints: ['electron/thread/worker.ts'],
        outfile: entry,
        bundle: true,
        format: 'cjs',
        platform: 'node',
        alias: { '~': process.cwd() },
        logLevel: 'silent',
        plugins: [
            {
                name: 'delayed-loader-fixture',
                setup(build) {
                    registerServiceResolver(build);
                    build.onLoad({ filter: /service\.generated\.ts$/ }, (args) =>
                        args.suffix === '?worker'
                            ? {
                                  contents: `export const loaders = { automation: async () => {
                    await new Promise(resolve => setTimeout(resolve, 100));
                    return import('~/service/automation.worker.ts');
                }};`,
                                  loader: 'ts',
                                  resolveDir: process.cwd(),
                              }
                            : undefined,
                    );
                },
            },
        ],
    });
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        (message, reply) => {
            reply?.({ kind: 'emit-ack', sequence: message.sequence });
        },
    );
    try {
        const result = scheduler
            .submit('produce', ['cancel before import', 1], { jobId: 'loading', started() {} })
            .catch((error) => error.code);
        scheduler.cancel('loading');
        expect(await result).toBe('ABORT_ERR');
    } finally {
        await scheduler.shutdown();
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('ordinary worker broadcasts reject another module instead of silently discarding the event', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-foreign-event-'));
    const entry = path.join(directory, 'worker.cjs');
    await build({
        entryPoints: ['electron/thread/worker.ts'],
        outfile: entry,
        bundle: true,
        format: 'cjs',
        platform: 'node',
        alias: { '~': process.cwd() },
        logLevel: 'silent',
        plugins: [
            {
                name: 'foreign-event-fixture',
                setup(build) {
                    build.onLoad({ filter: /service\.generated\.ts$/ }, (args) => ({
                        contents:
                            args.suffix === '?worker'
                                ? `export const loaders = { automation: () => import('~/tests/thread/workers/foreign-event.ts') };`
                                : `export const directGroups = ['automation', 'stream'];`,
                        loader: 'ts',
                        resolveDir: process.cwd(),
                    }));
                },
            },
        ],
    });
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        () => {},
    );
    try {
        const outcome = await scheduler.call('run', []).then(
            () => null,
            (error) => error.code,
        );
        expect(outcome).toBe('EVENT_WRONG_MODULE');
    } finally {
        await scheduler.shutdown();
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('a real cleanup failure after abort is not disguised as successful cancellation', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-cleanup-'));
    const entry = path.join(directory, 'worker.cjs');
    await build({
        entryPoints: ['electron/thread/worker.ts'],
        outfile: entry,
        bundle: true,
        format: 'cjs',
        platform: 'node',
        alias: { '~': process.cwd() },
        logLevel: 'silent',
        plugins: [
            {
                name: 'cleanup-fixture',
                setup(build) {
                    build.onLoad({ filter: /service\.generated\.ts$/ }, (args) =>
                        args.suffix === '?worker'
                            ? {
                                  contents: `export const loaders = { automation: () => import('~/tests/thread/workers/cleanup.ts') };`,
                                  loader: 'ts',
                                  resolveDir: process.cwd(),
                              }
                            : undefined,
                    );
                },
            },
        ],
    });
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        (message, reply) => {
            reply?.({ kind: 'emit-ack', sequence: message.sequence, credit: message.sequence });
            if (message.kind === 'task-event') scheduler.cancel('cleanup');
        },
    );
    try {
        await scheduler.initialize();
        const outcome = await scheduler.submit('run', [], { jobId: 'cleanup', started() {} }).then(
            () => null,
            (error) => ({ code: error.code, message: error.message }),
        );
        expect(outcome).toEqual({ code: 'HANDLER_ERROR', message: 'CLEANUP_FAILED' });
    } finally {
        await scheduler.shutdown();
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('real worker acceptance is independent of consumer ACKs; occupied pool still accepts cancellation', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-backpressure-'));
    const entry = path.join(directory, 'thread-worker.cjs');
    await build({
        entryPoints: ['electron/thread/worker.ts'],
        outfile: entry,
        bundle: true,
        format: 'cjs',
        platform: 'node',
        alias: { '~': process.cwd() },
        logLevel: 'silent',
        external: ['@centlu/agent-core'],
        plugins: [ipcModulesPlugin()],
    });
    const stream = new TaskStream();
    stream.subscribe('slow', () => {}); // deliberately withhold consumption ACKs
    let payloads = 0;
    let full!: () => void;
    const blocked = new Promise<void>((resolve) => {
        full = resolve;
    });
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        (message, reply) => {
            if (message.kind === 'task-event') {
                payloads++;
                stream.accept(message.data);
                if (payloads === 3) full();
                reply?.({ kind: 'emit-ack', sequence: message.sequence });
            }
        },
        { maxWorkers: 1, queueLimit: 1, queueWaitMs: 1000, shutdownMs: 100 },
    );
    try {
        await scheduler.initialize();
        const result = scheduler
            .submit('produce', ['x'.repeat(100_000), 100], { jobId: 'blocked', started() {} })
            .catch((error) => error.code);
        const queued = scheduler.call('produce', []).catch((error) => error.code);
        await blocked;
        expect(payloads).toBeGreaterThanOrEqual(3); // no consumer ACK, yet acceptance continues
        expect(stream.stats().bytes).toBeGreaterThan(256 * 1024);
        expect(scheduler.stats()).toEqual({ workers: 1, active: 1, queued: 1 });
        stream.cancel();
        scheduler.cancel('blocked');
        expect(await result).toBe('ABORT_ERR');
        await queued;
    } finally {
        stream.close();
        await scheduler.shutdown();
        fs.rmSync(directory, { recursive: true, force: true });
    }
}, 5000);
