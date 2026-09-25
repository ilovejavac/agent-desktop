import { test, expect } from 'bun:test';
import { Worker } from 'node:worker_threads';
import { Scheduler } from '../../electron/thread/pool.ts';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
function setup(extra = {}) {
    return new Scheduler(['a', 'b'], () => new Worker(new URL('./worker.cjs', import.meta.url)), () => {},
        { cpuBudget: 2, queueLimit: 1, queueWaitMs: 40, shutdownMs: 80, ...extra });
}
test('independent pools; returned Promise owns slot; bounded queue and expiry', async () => {
    const s = setup();
    try {
        const running = s.call('a', 'wait', [150, 42]);
        const queued = s.call('a', 'wait', [0]).catch(e => e.code);
        await expect(s.call('a', 'wait', [0])).rejects.toMatchObject({ code: 'QUEUE_FULL' });
        expect(await s.call('b', 'wait', [0, 7])).toBe(7);
        expect(await queued).toBe('QUEUE_TIMEOUT');
        expect(await running).toBe(42);
    } finally { await s.shutdown(); }
});
test('idle workers are selected round-robin after lazy expansion', async () => {
    const s = setup({ cpuBudget: 4, queueWaitMs: 1000 });
    try {
        await Promise.all([s.call('a', 'wait', [20]), s.call('a', 'wait', [20])]);
        const ids = [];
        for (let i = 0; i < 4; i++) ids.push(await s.call('a', 'identity', []));
        expect(ids[0]).not.toBe(ids[1]);
        expect(ids[0]).toBe(ids[2]);
        expect(ids[1]).toBe(ids[3]);
    } finally { await s.shutdown(); }
});
test('100 queued calls allowed; next fails; shutdown rejects queued calls', async () => {
    const s = setup({ queueLimit: 100, queueWaitMs: 1000 });
    const running = s.call('a', 'hang', []).catch(e => e.code);
    const queued = Array.from({ length: 100 }, () => s.call('a', 'wait', []).catch(e => e.code));
    await expect(s.call('a', 'wait', [])).rejects.toMatchObject({ code: 'QUEUE_FULL' });
    await s.shutdown();
    expect(await running).toBe('SHUTDOWN');
    expect(await Promise.all(queued)).toEqual(Array(100).fill('SHUTDOWN'));
});
test('crash fails once then queued work uses replacement', async () => {
    const s = setup({ queueWaitMs: 1000 });
    const crash = s.call('a', 'crash', []).catch(e => e.code);
    const next = s.call('a', 'wait', [0, 99]);
    expect(await crash).toBe('WORKER_EXIT');
    expect(await next).toBe(99);
    await s.shutdown();
});
test('void background task does not own execution slot; shutdown bounded', async () => {
    const s = setup();
    expect(await s.call('a', 'void', [200])).toBe('void');
    expect(await s.call('a', 'wait', [0, 1])).toBe(1);
    const hung = s.call('a', 'hang', []).catch(e => e.code);
    await sleep(10);
    const start = Date.now();
    await s.shutdown();
    expect(Date.now() - start).toBeLessThan(500);
    expect(await hung).toBe('SHUTDOWN');
    await expect(s.call('b', 'wait', [])).rejects.toMatchObject({ code: 'SHUTDOWN' });
});
