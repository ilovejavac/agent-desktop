import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { setTimeout as delay } from 'node:timers/promises';
import { Scheduler } from '../../electron/thread/pool.ts';

// Intentionally separate from fast unit tests: real production 60s wall-clock retention.
const a = new Scheduler(
    () => new Worker(new URL('./worker.cjs', import.meta.url)),
    () => {},
);
const b = new Scheduler(
    () => new Worker(new URL('./worker.cjs', import.meta.url)),
    () => {},
);
const started = Date.now();
try {
    await Promise.all([a.initialize(), b.initialize()]);
    const busy = a.call('wait', [63_000, 'I/O completed']);
    await Promise.all(Array.from({ length: 9 }, () => a.call('wait', [20])));
    const expanded = { a: a.stats(), b: b.stats() };
    assert.equal(expanded.a.workers, 10);
    assert.equal(expanded.a.active, 1);
    assert.equal(expanded.b.workers, 1);
    console.log('POOL_EXPANDED', JSON.stringify(expanded));
    await delay(61_000);
    const retired = { a: a.stats(), b: b.stats() };
    assert.deepEqual(retired.a, { workers: 1, active: 1, queued: 0 });
    assert.deepEqual(retired.b, { workers: 1, active: 0, queued: 0 });
    assert.equal(await busy, 'I/O completed');
    console.log('PRODUCTION_IDLE_PASS', JSON.stringify({ elapsedMs: Date.now() - started, retired }));
} finally {
    await Promise.all([a.shutdown(), b.shutdown()]);
}
