import { isMainThread } from 'node:worker_threads';
import { setTimeout as delay } from 'node:timers/promises';
import { emit, task } from '~/electron/service.ts';
import { serialize } from 'node:v8';

if (isMainThread) throw new Error('THREAD_TOP_LEVEL_MUST_BE_WORKER_7ef3');
export default {
    noSnapshot: task(async (signal) => {
        for (let index = 0; index < 150; index++) await emit.probe.tick({ index });
        await delay(3000, undefined, { signal });
        return 150;
    }),
    staleSnapshot: task.withSnapshot<{ count: number }>()(async (signal, snapshot) => {
        let count = 0;
        snapshot.provide(async () => {
            const cut = snapshot.capture({ count });
            await delay(400);
            return cut;
        });
        for (let index = 0; index < 1500; index++) {
            count++;
            await emit.probe.tick({ index });
            await delay(1, undefined, { signal });
        }
        return count;
    }),
    binary: task(async (signal, oversize: boolean) => {
        const limit = 256 * 1024;
        const channel = 'probe:binary:events';
        const overhead = serialize({ channel, payload: { bytes: new Uint8Array(limit), index: 0 } }).byteLength - limit;
        const bytes = new Uint8Array(limit - overhead + (oversize ? 1 : 0)).fill(17);
        const encodedBytes = serialize({ channel, payload: { bytes, index: 0 } }).byteLength;
        await emit.probe.binary({ bytes, index: 0 });
        bytes.fill(99); // the accepted representation must already be independent
        await delay(1500, undefined, { signal });
        return { encodedBytes, payloadBytes: bytes.length };
    }),
    binarySnapshot: task.withSnapshot<{ buffer: ArrayBuffer; view: DataView; bytes: Uint8Array }>()(
        async (signal, snapshot, input: Uint8Array) => {
            const bytes = Uint8Array.from(input);
            const buffer = bytes.buffer;
            snapshot.provide(() => snapshot.capture({ buffer, view: new DataView(buffer, 1, 2), bytes }));
            await delay(5000, undefined, { signal });
        },
    ),
    echo(value: number) {
        return value;
    },
    largeResult: task((_signal, bytes: number) => 'x'.repeat(bytes)),
    stateProbe: task(async (signal) => {
        try {
            await delay(10_000, undefined, { signal });
        } finally {
            await delay(500);
        }
    }),
    ordinaryEnvelope() {
        return { kind: 'task-accepted', jobId: 'business', state: 'business' };
    },
    async wait(ms: number) {
        await new Promise((r) => setTimeout(r, ms));
        return ms;
    },
    sync(ms: number) {
        const end = Date.now() + ms;
        while (Date.now() < end) {}
        return ms;
    },
    crash() {
        process.exit(8);
    },
    hang() {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
    },
};
