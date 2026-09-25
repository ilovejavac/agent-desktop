import { isMainThread } from 'node:worker_threads';
import { setTimeout as delay } from 'node:timers/promises';
import { task } from '~/electron/service.ts';
if (isMainThread) throw new Error('THREAD_TOP_LEVEL_MUST_BE_WORKER_7ef3');
export default {
    echo(value: number) { return value; },
    largeResult: task((_signal, bytes: number) => 'x'.repeat(bytes)),
    stateProbe: task(async signal => {
        try { await delay(2000, undefined, { signal }); }
        finally { await delay(200); }
    }),
    ordinaryEnvelope() { return { kind: 'task-accepted', jobId: 'business', state: 'business' }; },
    async wait(ms: number) { await new Promise(r => setTimeout(r, ms)); return ms; },
    sync(ms: number) { const end = Date.now() + ms; while (Date.now() < end) {} return ms; },
    crash() { process.exit(8); },
    hang() { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); },
};
