import { thread } from '~/electron/thread/contract.ts';
import { isMainThread } from 'node:worker_threads';
if (isMainThread) throw new Error('THREAD_TOP_LEVEL_MUST_BE_WORKER_7ef3');
export default thread({
    echo(value: number) { return value; },
    async wait(ms: number) { await new Promise(r => setTimeout(r, ms)); return ms; },
    sync(ms: number) { const end = Date.now() + ms; while (Date.now() < end) {} return ms; },
    crash() { process.exit(8); },
    hang() { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); },
});
