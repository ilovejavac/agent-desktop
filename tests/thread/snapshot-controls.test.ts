import { expect, test } from 'bun:test';
import { deserialize } from 'node:v8';
import { build } from 'esbuild';
import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Scheduler } from '../../electron/thread/pool.ts';
import { TaskStream } from '../../electron/thread/task-stream.ts';
import { type Execution, snapshotSource } from '../../electron/thread/context.ts';

test('snapshot capture fixes its value and watermark before an asynchronous read completes', async () => {
    const execution: Execution = { id: 1, jobId: 'one', signal: new AbortController().signal, sequence: 3, closed: false };
    const snapshots = snapshotSource(execution);
    const business = { items: ['a', 'b', 'c'] };
    const gate = Promise.withResolvers<void>();
    snapshots.source.provide(async () => {
        const cut = snapshots.source.capture(business);
        await gate.promise;
        return cut;
    });
    const pending = snapshots.read();
    business.items.push('d');
    execution.sequence = 4;
    gate.resolve();
    const snapshot = await pending;
    expect(snapshot.sequence).toBe(3);
    expect(deserialize(snapshot.data)).toEqual({ items: ['a', 'b', 'c'] });
    snapshots.close();
    await expect(snapshots.read()).rejects.toMatchObject({ code: 'JOB_TERMINAL' });
});

test('snapshot reader must exist and return a capture from its own execution', async () => {
    const create = () => snapshotSource({ id: 1, jobId: 'one', signal: new AbortController().signal, sequence: 0, closed: false });
    const one = create(),
        other = create();
    await expect(one.read()).rejects.toMatchObject({ code: 'JOB_SNAPSHOT_UNAVAILABLE' });
    one.source.provide(() => other.source.capture('foreign'));
    await expect(one.read()).rejects.toMatchObject({ code: 'JOB_SNAPSHOT_INCONSISTENT' });
    one.close();
    other.close();
});

test('real workers provide independent snapshots while the pool is full and continue emitting beyond the captured cut', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-snapshot-'));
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
                name: 'snapshot-fixture',
                setup(build) {
                    build.onLoad({ filter: /service\.generated\.ts$/ }, (args) =>
                        args.suffix === '?worker'
                            ? {
                                  contents: `export const loaders = { automation: () => import('~/tests/thread/workers/snapshot.ts') };`,
                                  loader: 'ts',
                                  resolveDir: process.cwd(),
                              }
                            : undefined,
                    );
                },
            },
        ],
    });
    const streams = new Map([
        ['A', new TaskStream()],
        ['B', new TaskStream()],
    ]);
    const begun = new Map([
        ['A', Promise.withResolvers<void>()],
        ['B', Promise.withResolvers<void>()],
    ]);
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        (message, reply) => {
            if (message.kind !== 'task-event') return;
            streams.get(message.jobId)!.accept(message.data);
            begun.get(message.jobId)!.resolve();
            reply?.({ kind: 'emit-ack', sequence: message.sequence });
        },
        { minWorkers: 2, maxWorkers: 2, tasksPerWorker: 1, queueLimit: 1, queueWaitMs: 1000, shutdownMs: 100 },
    );
    try {
        await scheduler.initialize();
        const a = scheduler.submit('run', ['A'], { jobId: 'A', started() {} });
        const b = scheduler.submit('run', ['B'], { jobId: 'B', started() {} });
        const queued = scheduler.submit('run', ['unused'], { jobId: 'queued', started() {} }).catch((error) => error.code);
        await Promise.all([...begun.values()].map((item) => item.promise));
        expect(scheduler.stats()).toEqual({ workers: 2, active: 2, queued: 1 });
        const cuts = await Promise.all(['A', 'B'].map((id) => scheduler.snapshot(id)));
        scheduler.cancel('queued');
        expect(await queued).toBe('ABORT_ERR');
        for (const [index, id] of ['A', 'B'].entries()) {
            const cut = cuts[index];
            const value = deserialize(cut.data) as { items: string[] };
            expect(value.items).toEqual(Array.from({ length: cut.sequence }, (_, i) => `${id}-${i}`));
            expect(streams.get(id)!.cursor().sequence).toBeGreaterThan(cut.sequence);
        }
        expect(await Promise.all([a, b])).toEqual([60, 60]);
        for (const [index, id] of ['A', 'B'].entries()) {
            const cut = cuts[index];
            const value = deserialize(cut.data) as { items: string[] };
            const stream = streams.get(id)!;
            stream.resume('recover', (message: any) => value.items.push(message.payload.text), stream.cursor(cut.sequence));
            expect(value.items).toEqual(Array.from({ length: 60 }, (_, i) => `${id}-${i}`));
            await expect(scheduler.snapshot(id)).rejects.toMatchObject({ code: 'JOB_SNAPSHOT_UNAVAILABLE' });
        }
    } finally {
        for (const stream of streams.values()) stream.close();
        await scheduler.shutdown();
        fs.rmSync(directory, { recursive: true, force: true });
    }
}, 5000);
