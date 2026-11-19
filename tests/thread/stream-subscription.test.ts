import { expect, test } from 'bun:test';
import { DirectClient } from '../../src/shared/lib/direct-client.ts';
import { TaskStream } from '../../electron/thread/task-stream.ts';

async function fixture(acknowledge = true) {
    const client = new DirectClient();
    const pair = new MessageChannel();
    const jobId = 'wali-job/x/g/live';
    const stream = new TaskStream(100, undefined, jobId, 'g');
    pair.port2.onmessage = ({ data }) => {
        const reply = (value?: unknown) => pair.port2.postMessage({ kind: 'result', id: data.id, value });
        if (data.kind === 'watch') reply({ jobId, state: 'running' });
        else if (data.kind === 'task-resume') {
            const cursor = data.after ?? stream.cursor(0);
            reply({ cursor, subscriptionId: data.subscriptionId, hasSnapshot: false });
            stream.resume(
                'client',
                (event) => pair.port2.postMessage({ ...(event as object), jobId, subscriptionId: data.subscriptionId }),
                cursor,
            );
        } else if (data.kind === 'task-subscribe')
            reply({
                cursor: stream.cursor(),
                afterSequence: stream.subscribe('client', (event) =>
                    pair.port2.postMessage({ ...(event as object), jobId, subscriptionId: data.subscriptionId }),
                ),
            });
        else if (data.kind === 'task-unsubscribe') {
            stream.unsubscribe('client');
            reply();
        } else if (data.kind === 'ack') {
            if (acknowledge) stream.ack('client', data.sequence);
        } else if (data.kind === 'call') reply();
    };
    client.connect(pair.port1);
    const job = await client.watch(jobId);
    return {
        job,
        stream,
        barrier: () => client.call('x', 'barrier', []),
        close() {
            client.dispose();
            pair.port2.close();
            stream.close();
        },
    };
}

test('replacement listener ignores old data already in the MessagePort transport', async () => {
    const f = await fixture();
    try {
        const off = f.job.events.item(() => {});
        await f.barrier();
        await f.stream.emit('x:item:events', 'old');
        off();
        const received: unknown[] = [];
        f.job.events.item((value) => received.push(value));
        await f.barrier();
        await f.stream.emit('x:item:events', 'new');
        await f.barrier();
        expect(received).toEqual(['new']);
    } finally {
        f.close();
    }
});

test('additional listener ignores already accepted data on the existing subscription', async () => {
    const f = await fixture();
    try {
        const first: unknown[] = [],
            late: unknown[] = [];
        f.job.events.item((value) => first.push(value));
        await f.barrier();
        await f.stream.emit('x:item:events', 'accepted');
        f.job.events.item((value) => late.push(value));
        await f.barrier();
        await f.barrier();
        await f.stream.emit('x:item:events', 'new');
        await f.barrier();
        expect(first).toEqual(['accepted', 'new']);
        expect(late).toEqual(['new']);
    } finally {
        f.close();
    }
});

test('listener fence excludes previously accepted events even when ACKs are withheld', async () => {
    const f = await fixture(false);
    try {
        const first: unknown[] = [],
            late: unknown[] = [];
        f.job.events.item((value) => first.push(value));
        await f.barrier();
        await f.stream.emit('x:item:events', 1);
        await f.stream.emit('x:item:events', 2);
        f.job.events.item((value) => late.push(value));
        await f.barrier();
        f.stream.ack('client', 1);
        await f.barrier();
        f.stream.ack('client', 2);
        await f.stream.emit('x:item:events', 3);
        await f.barrier();
        expect(first).toEqual([1, 2, 3]);
        expect(late).toEqual([3]);
    } finally {
        f.close();
    }
});
