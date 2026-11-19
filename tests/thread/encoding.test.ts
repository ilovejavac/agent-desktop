import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Scheduler } from '../../electron/thread/pool.ts';
import { TaskStream } from '../../electron/thread/task-stream.ts';

test('worker emitter transfers dedicated bytes; slow consumption cannot block 150 accepts or corrupt replay', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-encoding-'));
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
                name: 'replay-fixture',
                setup(build) {
                    build.onLoad({ filter: /service\.generated\.ts$/ }, (args) =>
                        args.suffix === '?worker'
                            ? {
                                  contents: `export const loaders = { automation: () => import('~/tests/thread/workers/replay.ts') };`,
                                  loader: 'ts',
                                  resolveDir: process.cwd(),
                              }
                            : undefined,
                    );
                },
            },
        ],
    });
    const stream = new TaskStream();
    const start = stream.cursor();
    const slow: any[] = [];
    stream.subscribe('slow', (message) => slow.push(message));
    let received = 0,
        dedicated = true;
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        (message, reply) => {
            if (message.kind !== 'task-event') return;
            received++;
            dedicated &&= message.data.byteOffset === 0 && message.data.byteLength === message.data.buffer.byteLength;
            stream.accept(message.data);
            reply?.({ kind: 'emit-ack', sequence: message.sequence });
        },
    );
    try {
        await scheduler.initialize();
        expect(await scheduler.submit('run', [], { jobId: 'encoding', started() {} })).toBe(150);
        expect(received).toBe(150);
        expect(dedicated).toBe(true);
        expect(slow.filter((message) => message.kind === 'task-event')).toHaveLength(64);
        expect(slow.at(-1).error.code).toBe('CLIENT_TOO_SLOW');
        const after = { ...start, sequence: 86 };
        stream.resume(
            'mutating',
            (message: any) => {
                message.payload.text = 'recipient mutation';
            },
            after,
        );
        for (const id of ['replay-1', 'replay-2']) {
            const replay: any[] = [];
            stream.resume(id, (message) => replay.push(message), after);
            expect(replay.map((message) => message.payload.text)).toEqual(Array.from({ length: 64 }, (_, i) => `original-${i + 86}`));
        }
    } finally {
        stream.close();
        await scheduler.shutdown();
        fs.rmSync(directory, { recursive: true, force: true });
    }
}, 5000);
