import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import { Worker } from 'node:worker_threads';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Scheduler } from '../../electron/thread/pool.ts';
import { DEFAULT_POOL, groupsOfPool, poolFor, poolIdFor, poolIdsFor } from '../../electron/thread/pools.ts';
import { ipcModulesPlugin } from '../../scripts/electron/ipc-plugin.ts';

test('没有显式归属的模块都落进共享池', () => {
    expect(poolIdFor('automation')).toBe('shared');
    expect(poolIdFor('project')).toBe('shared');
    expect(poolIdFor('knowledge')).toBe('shared');
});

test('共享池配置与容量推导', () => {
    expect(poolFor('shared')).toBe(DEFAULT_POOL);
    expect(DEFAULT_POOL).toMatchObject({
        minWorkers: 3,
        maxWorkers: 6,
        tasksPerWorker: 6,
        spreadTasks: false,
        reservedForTasks: 1,
        reservedForPlain: 1,
    });
    // 没有独立的并发旋钮：task 上限 = 可用 worker 数 × 每 worker 的 task 数
    expect(DEFAULT_POOL).not.toHaveProperty('concurrency');
});

test('chat runtime and actions share one resident worker in a dedicated lazy pool', () => {
    expect(poolIdFor('chatRuntime')).toBe('chatRuntime');
    expect(poolIdFor('actions')).toBe('chatRuntime');
    expect(poolFor('chatRuntime')).toMatchObject({ minWorkers: 1, maxWorkers: 1, lazy: true });
    expect(groupsOfPool('shared', ['automation', 'actions', 'chatRuntime', 'highlight'])).toEqual(['automation']);
});

test('着色独立成池：懒启动、无常驻 worker、上限 2', () => {
    expect(poolIdFor('highlight')).toBe('highlight');
    expect(poolFor('highlight')).toMatchObject({ minWorkers: 0, maxWorkers: 2, lazy: true });
    expect(poolIdsFor(['automation', 'highlight'])).toEqual(['highlight', 'shared']);
});

test('只为真实存在的池 fork，且能算出池里的模块', () => {
    expect(poolIdsFor(['automation', 'highlight'])).toEqual(['highlight', 'shared']);
    expect(poolIdsFor(['automation', 'index', 'project'])).toEqual(['shared']);
    expect(groupsOfPool('shared', ['automation', 'highlight', 'project'])).toEqual(['automation', 'project']);
    expect(groupsOfPool('highlight', ['automation', 'highlight', 'project'])).toEqual(['highlight']);
});

test('共享池启动常驻线程，超过 30 个 task 时排队', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-pools-'));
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
    const pool = poolFor('shared');
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        (message, reply) => {
            if (message?.kind === 'task-event') reply?.({ kind: 'emit-ack', sequence: message.sequence });
        },
        { ...pool, queueWaitMs: 5000, shutdownMs: 200 },
    );
    try {
        await scheduler.initialize();
        expect(scheduler.stats().workers).toBe(pool.minWorkers);
        expect(scheduler.capacity.concurrency).toBe(30);

        const total = 32;
        const jobs = Array.from({ length: total }, (_unused, index) =>
            scheduler.submit('produce', ['p', 3], { jobId: `job-${index}`, group: 'automation', started() {} }),
        );
        expect(scheduler.stats()).toEqual({ workers: 5, active: 30, queued: 2 });

        expect(await Promise.all(jobs)).toEqual(Array(total).fill(3));
        expect(scheduler.stats()).toEqual({ workers: 5, active: 0, queued: 0 });
    } finally {
        await scheduler.shutdown();
        fs.rmSync(directory, { recursive: true, force: true });
    }
}, 30_000);

async function mixedScheduler(extra: Record<string, unknown> = {}) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-mixed-'));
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
    const scheduler = new Scheduler(
        () => new Worker(entry, { workerData: { group: 'automation' } }),
        (message, reply) => {
            if (message?.kind === 'task-event') reply?.({ kind: 'emit-ack', sequence: message.sequence });
        },
        {
            minWorkers: 1,
            maxWorkers: 1,
            concurrency: 8,
            idleMs: 600_000,
            queueWaitMs: 5_000,
            shutdownMs: 200,
            spreadTasks: false,
            ...extra,
        },
    );
    await scheduler.initialize();
    return { scheduler, cleanup: () => fs.rmSync(directory, { recursive: true, force: true }) };
}

test('普通函数不会插进正在跑 task 的 worker', async () => {
    const { scheduler, cleanup } = await mixedScheduler();
    try {
        // produce 内部 30ms × 20 ≈ 600ms
        const task = scheduler.submit('produce', ['p', 20], { jobId: 'long', group: 'automation', started() {} });
        await new Promise((resolve) => setTimeout(resolve, 100));
        // maxWorkers=1 且 worker 在跑 task：普通调用必须排队，不能插进同一个线程
        const blocked = scheduler.call('produce', ['q', 1], 'automation').catch((error) => error.code);
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(scheduler.stats()).toMatchObject({ workers: 1, active: 1, queued: 1 });
        expect(await task).toBe(20);
        await blocked;
    } finally {
        await scheduler.shutdown();
        cleanup();
    }
}, 20_000);

test('task 不会插进正在跑普通函数的 worker', async () => {
    // 用受控的假 worker 观察投递位置，避免依赖具体业务模块。
    const sent: any[][] = [];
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
            queueMicrotask(() => worker.emit('message', { kind: 'ready', tasks: [] }));
            return worker as unknown as Worker;
        },
        () => {},
        { minWorkers: 1, maxWorkers: 2, concurrency: 8, idleMs: 600_000, shutdownMs: 10, spreadTasks: false },
    );
    try {
        await pool.initialize();
        // 普通函数先占住唯一的 worker，且永不返回
        void pool.call('work', [], 'g').catch(() => {});
        // task 到达：绝不插进跑普通函数的那条线程，而是自己开一个（上限 12 里还有位置）
        void pool.submit('work', [], { jobId: 'T', group: 'g', started() {} }).catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(pool.stats()).toMatchObject({ workers: 2, active: 2 });
        expect(sent[0].filter((message) => message.kind === 'call')).toHaveLength(1);
        expect(sent[1].filter((message) => message.kind === 'call')).toHaveLength(1);
    } finally {
        await pool.shutdown();
    }
});

function fakePool(options: Record<string, unknown>) {
    const sent: any[][] = [];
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
            queueMicrotask(() => worker.emit('message', { kind: 'ready', tasks: [] }));
            return worker as unknown as Worker;
        },
        () => {},
        { minWorkers: 1, maxWorkers: 4, concurrency: 10, idleMs: 600_000, shutdownMs: 10, ...options },
    );
    return { pool, sent };
}

test('普通函数占不满 worker：最后一格永远留给 task', async () => {
    const { pool, sent } = fakePool({ maxWorkers: 4, reservedForTasks: 2 });
    try {
        await pool.initialize();
        for (let i = 0; i < 5; i++) void pool.call('work', [`p${i}`], 'g').catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 40));
        // 4 个 worker 里必须留 2 个给 task，普通函数最多占 2 个
        expect(pool.stats()).toMatchObject({ workers: 2, active: 2, queued: 3 });
        expect(sent).toHaveLength(2);
    } finally {
        await pool.shutdown();
    }
});

test('没有空闲 worker 时 task 自己开一个，后续 task 加入它', async () => {
    const { pool, sent } = fakePool({ maxWorkers: 4, minWorkers: 1, concurrency: 10, tasksPerWorker: 8 });
    try {
        await pool.initialize();
        // 普通函数占掉唯一的常驻 worker
        void pool.call('work', ['p'], 'g').catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 20));
        // 5 个 task：第一个自己开 worker，其余 4 个加入它
        for (let i = 0; i < 5; i++) {
            void pool.submit('work', [`t${i}`], { jobId: `t${i}`, group: 'g', started() {} }).catch(() => {});
        }
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(pool.stats()).toMatchObject({ workers: 2, active: 6, queued: 0 });
        expect(sent[1].filter((message) => message.kind === 'call')).toHaveLength(5);
    } finally {
        await pool.shutdown();
    }
});

test('task 吃满 concurrency 也不挡普通函数', async () => {
    const { pool } = fakePool({ maxWorkers: 6, concurrency: 2, spreadTasks: true });
    try {
        await pool.initialize();
        void pool.submit('work', ['t1'], { jobId: 't1', group: 'g', started() {} }).catch(() => {});
        void pool.submit('work', ['t2'], { jobId: 't2', group: 'g', started() {} }).catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(pool.stats()).toMatchObject({ active: 2, queued: 0 });
        // task 已经吃满 concurrency：普通函数仍然要能拿到自己的 worker
        void pool.call('work', ['p1'], 'g').catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(pool.stats()).toMatchObject({ active: 3, queued: 0 });
    } finally {
        await pool.shutdown();
    }
});

test('affinity worker 被普通函数占用时，新 task 不会插进去', async () => {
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
        { minWorkers: 1, maxWorkers: 1, concurrency: 8, reservedForTasks: 0, shutdownMs: 10 },
    );
    try {
        await pool.initialize();
        const first = pool.submit('work', ['t1'], { jobId: 'T1', group: 'g', started() {} }).catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 20));
        // 完成第一个 task：affinity 现在指向这个 worker
        workers[0].emit('message', { kind: 'result', id: sent[0][0].id, value: 'ok' });
        await first;
        await new Promise((resolve) => setTimeout(resolve, 10));
        // 普通函数占用了这个 worker（此时它是唯一一个，也是 affinity 目标）
        void pool.call('work', ['p1'], 'g').catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(pool.stats()).toMatchObject({ workers: 1, active: 1, queued: 0 });
        // 新 task 到达：affinity 命中但它正在跑普通函数 → 跳过，排队等待，绝不插入
        void pool.submit('work', ['t2'], { jobId: 'T2', group: 'g', started() {} }).catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(pool.stats()).toMatchObject({ workers: 1, active: 1, queued: 1 });
        expect(sent[0].filter((message) => message.kind === 'call')).toHaveLength(2);
    } finally {
        await pool.shutdown();
    }
});

test('同一 tick 并发提交：普通函数各占一个 worker，不会抢到同一个', async () => {
    const { pool, sent } = fakePool({ ...poolFor('shared'), concurrency: undefined });
    try {
        await pool.initialize();
        for (let i = 0; i < 50; i++) void pool.call('work', ['p' + i], 'g').catch(() => {});
        expect(pool.stats()).toEqual({ workers: 5, active: 5, queued: 45 });
        const used = sent.filter((messages) => messages.some((m) => m.kind === 'call'));
        expect(used).toHaveLength(5);
        for (const messages of used) expect(messages.filter((m) => m.kind === 'call')).toHaveLength(1);
    } finally {
        await pool.shutdown();
    }
});

test('共享池普通调用占满额度后，task 仍能使用第 6 个 worker', async () => {
    const { pool, sent } = fakePool({ ...poolFor('shared'), concurrency: undefined });
    try {
        await pool.initialize();
        for (let i = 0; i < 20; i++) {
            void pool.call('work', ['p' + i], 'g').catch(() => {});
            void pool.submit('work', ['t' + i], { jobId: 'T' + i, group: 'g', started() {} }).catch(() => {});
        }
        expect(pool.stats()).toEqual({ workers: 6, active: 11, queued: 29 });
        for (const messages of sent) {
            const calls = messages.filter((message) => message.kind === 'call');
            const plain = calls.filter((message) => !message.jobId);
            const tasks = calls.filter((message) => message.jobId);
            expect(plain.length).toBeLessThanOrEqual(1);
            expect(tasks).toHaveLength(plain.length === 0 ? 6 : 0);
        }
    } finally {
        await pool.shutdown();
    }
});

test('队头被普通函数上限卡住时，后面的 task 仍能拿到名额', async () => {
    const { pool } = fakePool({ maxWorkers: 4, minWorkers: 1, concurrency: 8, reservedForTasks: 2, reservedForPlain: 2 });
    try {
        await pool.initialize();
        // 3 个普通函数：上限 4-2=2，第 3 个排队（队头被卡住）
        for (let i = 0; i < 3; i++) void pool.call('work', ['p' + i], 'g').catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(pool.stats()).toMatchObject({ workers: 2, active: 2, queued: 1 });
        // task 到达：不能因为队头那个普通函数排不上就一起被堵住，它应该自己开 worker
        void pool.submit('work', ['t1'], { jobId: 'T1', group: 'g', started() {} }).catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(pool.stats()).toMatchObject({ workers: 3, active: 3, queued: 1 });
    } finally {
        await pool.shutdown();
    }
});

test('minWorkers: 0 —— 用到才起 worker，空闲后回收到 0', async () => {
    const sent: any[][] = [];
    const workers: EventEmitter[] = [];
    const pool = new Scheduler(
        () => {
            const messages: any[] = [];
            const worker = Object.assign(new EventEmitter(), {
                postMessage(message: unknown) {
                    messages.push(message);
                },
                terminate: async () => {
                    worker.emit('exit', 0);
                    return 0;
                },
            });
            sent.push(messages);
            workers.push(worker);
            queueMicrotask(() => worker.emit('message', { kind: 'ready', tasks: [] }));
            return worker as unknown as Worker;
        },
        () => {},
        { minWorkers: 0, maxWorkers: 2, idleMs: 30, queueWaitMs: 10_000, shutdownMs: 10, reservedForTasks: 0, reservedForPlain: 0 },
    );
    try {
        await pool.initialize();
        // 初始化不起任何 worker
        expect(pool.stats().workers).toBe(0);

        const job = pool.call('work', [], 'g');
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(pool.stats()).toMatchObject({ workers: 1, active: 1 });

        workers[0].emit('message', { kind: 'result', id: sent[0][0].id, value: 'ok' });
        expect(await job).toBe('ok');

        // 空闲后回收到 0（而不是像 minWorkers=1 那样留一个）
        await new Promise((resolve) => setTimeout(resolve, 150));
        expect(pool.stats().workers).toBe(0);
    } finally {
        await pool.shutdown();
    }
});
