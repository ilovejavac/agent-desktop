import { expect, test } from 'bun:test';
import { Worker } from 'node:worker_threads';
import { EventEmitter } from 'node:events';
import { Scheduler } from '../../electron/thread/pool.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function setup(extra = {}) {
    return new Scheduler(
        () => new Worker(new URL('./worker.cjs', import.meta.url)),
        () => {},
        { maxWorkers: 1, queueLimit: 1, queueWaitMs: 40, shutdownMs: 80, ...extra },
    );
}
test('snapshot control reaches the owning busy worker without entering a full queue', async () => {
    const sent: any[][] = [];
    const workers: EventEmitter[] = [];
    const pool = new Scheduler(
        () => {
            const messages: any[] = [];
            const worker = Object.assign(new EventEmitter(), {
                postMessage(message: unknown) {
                    messages.push(message);
                },
                terminate: async () => 0,
            });
            sent.push(messages);
            workers.push(worker);
            queueMicrotask(() => worker.emit('message', { kind: 'ready', tasks: [] }));
            return worker as unknown as Worker;
        },
        () => {},
        { minWorkers: 2, maxWorkers: 2, tasksPerWorker: 1, queueLimit: 1, shutdownMs: 10 },
    );
    await pool.initialize();
    const a = pool.submit('run', [], { jobId: 'A', started() {} }).catch(() => {});
    const b = pool.submit('run', [], { jobId: 'B', started() {} }).catch(() => {});
    const queued = pool.call('wait', []).catch(() => {});
    try {
        const pending = pool.snapshot('B');
        const request = sent[1].find((message) => message.kind === 'snapshot');
        expect(request).toMatchObject({ jobId: 'B', id: sent[1][0].id });
        expect(sent[0].filter((message) => message.kind === 'snapshot')).toHaveLength(0);
        expect(pool.stats()).toEqual({ workers: 2, active: 2, queued: 1 });
        workers[1].emit('message', { ...request, kind: 'snapshot-result', snapshot: { sequence: 7, data: new Uint8Array([1]) } });
        expect(await pending).toEqual({ sequence: 7, data: new Uint8Array([1]) });
    } finally {
        await pool.shutdown();
        await Promise.all([a, b, queued]);
    }
});
test('independent pools; returned Promise owns slot; bounded queue and expiry', async () => {
    const s = setup(),
        other = setup();
    try {
        const running = s.call('wait', [150, 42]);
        const queued = s.call('wait', [0]).catch((e) => e.code);
        await expect(s.call('wait', [0])).rejects.toMatchObject({ code: 'QUEUE_FULL' });
        expect(await other.call('wait', [0, 7])).toBe(7);
        expect(await queued).toBe('QUEUE_TIMEOUT');
        expect(await running).toBe(42);
    } finally {
        await Promise.all([s.shutdown(), other.shutdown()]);
    }
});
test('idle workers are selected round-robin after lazy expansion', async () => {
    const s = setup({ maxWorkers: 2, queueWaitMs: 1000 });
    try {
        await Promise.all([s.call('wait', [20]), s.call('wait', [20])]);
        const ids = [];
        for (let i = 0; i < 4; i++) ids.push(await s.call('identity', []));
        expect(ids[0]).not.toBe(ids[1]);
        expect(ids[0]).toBe(ids[2]);
        expect(ids[1]).toBe(ids[3]);
    } finally {
        await s.shutdown();
    }
});
test('50 queued calls allowed; next fails; shutdown rejects queued calls', async () => {
    const s = setup({ queueLimit: 50, queueWaitMs: 1000 });
    const running = s.call('hang', []).catch((e) => e.code);
    const queued = Array.from({ length: 50 }, () => s.call('wait', []).catch((e) => e.code));
    await expect(s.call('wait', [])).rejects.toMatchObject({ code: 'QUEUE_FULL' });
    await s.shutdown();
    expect(await running).toBe('SHUTDOWN');
    expect(await Promise.all(queued)).toEqual(Array(50).fill('SHUTDOWN'));
});
test('crash fails once then queued work uses replacement', async () => {
    const s = setup({ queueWaitMs: 1000 });
    const crash = s.call('crash', []).catch((e) => e.code);
    const next = s.call('wait', [0, 99]);
    expect(await crash).toBe('WORKER_EXIT');
    expect(await next).toBe(99);
    await s.shutdown();
});
test('void background task does not own execution slot; shutdown bounded', async () => {
    const s = setup();
    expect(await s.call('void', [200])).toBe('void');
    expect(await s.call('wait', [0, 1])).toBe(1);
    const hung = s.call('hang', []).catch((e) => e.code);
    await sleep(10);
    const start = Date.now();
    await s.shutdown();
    expect(Date.now() - start).toBeLessThan(500);
    expect(await hung).toBe('SHUTDOWN');
    await expect(s.call('wait', [])).rejects.toMatchObject({ code: 'SHUTDOWN' });
});

test('dispatched arguments are released without mutating caller input or queued arguments', async () => {
    const pool = setup({ queueWaitMs: 1000 });
    const payload = new Uint8Array(512 * 1024).fill(17);
    const args: unknown[] = [40, payload];
    const first = pool.call('wait', args);
    const second = pool.call('wait', [0, payload]);
    const settled = Promise.allSettled([first, second]);
    try {
        const retained = pool as unknown as { slots: { job: { args: unknown[] } }[]; queue: { args: unknown[] }[] };
        expect(retained.slots[0].job.args.length).toBe(0);
        expect(retained.queue[0].args[1]).toBe(payload);
        expect(args.length).toBe(2);
        for (const result of (await Promise.all([first, second])) as Uint8Array[]) {
            expect(result.byteLength).toBe(payload.byteLength);
            expect(result[128]).toBe(17);
        }
    } finally {
        await pool.shutdown();
        await settled;
    }
});

test('queued task cancellation bypasses occupied workers and never executes', async () => {
    const s = setup({ queueWaitMs: 1000 });
    const running = s.call('wait', [80, 1]);
    const queued = s
        .submit('wait', [0, 2], {
            jobId: 'job-queued',
            started() {
                throw new Error('cancelled task started');
            },
        })
        .catch((e) => e.code);
    expect(s.stats().queued).toBe(1);
    s.cancel('job-queued');
    expect(await queued).toBe('ABORT_ERR');
    expect(s.stats().queued).toBe(0);
    expect(await running).toBe(1);
    await s.shutdown();
});

test('capacity is per module, with production defaults 1/10/50', async () => {
    const s = new Scheduler(
        () => new Worker(new URL('./worker.cjs', import.meta.url)),
        () => {},
    );
    try {
        expect(s.capacity.core).toBe(1);
        expect(s.capacity.max).toBe(10);
    } finally {
        await s.shutdown();
    }
});
test.each([false, true])('an unused replacement cannot loop after crashing (ready=%s)', async (readyBeforeExit) => {
    const workers: EventEmitter[] = [];
    const s = new Scheduler(
        () => {
            const worker = Object.assign(new EventEmitter(), { terminate: async () => 0, postMessage() {} });
            workers.push(worker);
            return worker as unknown as Worker;
        },
        () => {},
    );
    try {
        const ready = s.initialize();
        workers[0].emit('message', { kind: 'ready' });
        await ready;
        workers[0].emit('exit', 1);
        expect(workers.length).toBe(2);
        if (readyBeforeExit) workers[1].emit('message', { kind: 'ready' });
        workers[1].emit('exit', 1); // even a ready replacement must not endlessly respawn
        expect(workers.length).toBe(2);
        const demanded = s.initialize();
        expect(workers.length).toBe(3);
        workers[2].emit('message', { kind: 'ready' });
        await demanded;
    } finally {
        await s.shutdown();
    }
});

test('shutdown waits for worker termination instead of reporting success while threads still exit', async () => {
    const exit = Promise.withResolvers<number>();
    const worker = Object.assign(new EventEmitter(), { postMessage() {}, terminate: () => exit.promise });
    const pool = new Scheduler(
        () => worker as unknown as Worker,
        () => {},
        { shutdownMs: 200 },
    );
    const initialized = pool.initialize();
    worker.emit('message', { kind: 'ready' });
    await initialized;
    let stopped = false;
    const pending = pool.shutdown().then(() => {
        stopped = true;
    });
    try {
        await Promise.resolve();
        await Promise.resolve();
        expect(stopped).toBe(false);
    } finally {
        exit.resolve(0);
        await pending;
    }
});

test('shutdown rejects pending readiness and initialize cannot resurrect a stopped pool', async () => {
    let spawned = 0;
    const pool = new Scheduler(
        () => {
            spawned++;
            return Object.assign(new EventEmitter(), { postMessage() {}, terminate: async () => 0 }) as unknown as Worker;
        },
        () => {},
    );
    const initializing = pool.initialize().then(
        () => 'ready',
        (error) => error.code,
    );
    await pool.shutdown();
    const initial = await Promise.race([initializing, sleep(10).then(() => 'still pending')]);
    const restarted = pool.initialize().then(
        () => 'ready',
        (error) => error.code,
    );
    const afterStop = await Promise.race([restarted, sleep(10).then(() => 'still pending')]);
    expect({ initial, afterStop, spawned }).toEqual({ initial: 'SHUTDOWN', afterStop: 'SHUTDOWN', spawned: 1 });
});

test('late ready during shutdown cannot resolve a pending initializer successfully', async () => {
    const worker = Object.assign(new EventEmitter(), { postMessage() {}, terminate: async () => 0 });
    const pool = new Scheduler(
        () => worker as unknown as Worker,
        () => {},
        { shutdownMs: 20 },
    );
    const initializing = pool.initialize().then(
        () => 'ready',
        (error) => error.code,
    );
    const running = pool.call('hang', []).catch((error) => error.code);
    const stopping = pool.shutdown();
    worker.emit('message', { kind: 'ready' });
    try {
        expect(await initializing).toBe('SHUTDOWN');
    } finally {
        await stopping;
        await running;
    }
});

test('termination uses the same shutdown deadline, even if a worker never exits', async () => {
    const worker = Object.assign(new EventEmitter(), { postMessage() {}, terminate: () => new Promise<number>(() => {}) });
    const pool = new Scheduler(
        () => worker as unknown as Worker,
        () => {},
        { shutdownMs: 20 },
    );
    const running = pool.call('hang', []).catch((error) => error.code);
    const stopped = await Promise.race([pool.shutdown().then(() => 'stopped'), sleep(150).then(() => 'deadline exceeded')]);
    expect(stopped).toBe('stopped');
    expect(await running).toBe('SHUTDOWN');
});

test('surplus idle workers retire while a waiting promise stays busy', async () => {
    const s = setup({ maxWorkers: 2, idleMs: 30, queueWaitMs: 1000 });
    try {
        const waiting = s.call('wait', [140, 42]);
        await s.call('wait', [0]);
        await sleep(80);
        expect(s.stats()).toMatchObject({ workers: 1, active: 1, queued: 0 });
        expect(await waiting).toBe(42);
    } finally {
        await s.shutdown();
    }
});
