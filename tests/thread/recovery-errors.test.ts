import { expect, test } from 'bun:test';
import { DirectClient, observeJobState } from '../../src/shared/lib/direct-client.ts';
import { TaskStream } from '../../electron/thread/task-stream.ts';

const jobId = 'wali-job/x/g/recovery';
const cursor = (sequence: number) => ({ jobId, generation: 'g', sequence });
async function recoveryFixture() {
    const client = new DirectClient(100);
    const stream = new TaskStream(undefined, undefined, jobId, 'g');
    const ports: MessagePort[] = [];
    const requests: any[] = [];
    let source: MessagePort;
    let token: string;
    let snapshotValue: unknown;
    let terminal: any;
    function connect() {
        const pair = new MessageChannel();
        source = pair.port2;
        ports.push(source);
        pair.port2.onmessage = ({ data }) => {
            requests.push(data);
            const reply = (value?: unknown, cause?: string) =>
                pair.port2.postMessage({
                    kind: 'result',
                    id: data.id,
                    value,
                    ...(cause ? { error: { code: cause, message: cause } } : {}),
                });
            if (data.kind === 'watch') reply(terminal ?? { jobId, state: 'running' });
            else if (data.kind === 'task-resume') {
                token = data.subscriptionId;
                const after = data.snapshot ? stream.cursor() : (data.after ?? cursor(0));
                try {
                    stream.validate(after);
                    reply({ cursor: after, hasSnapshot: Boolean(data.snapshot), snapshot: snapshotValue, subscriptionId: token });
                    stream.resume(
                        token,
                        (event) => pair.port2.postMessage({ ...(event as object), jobId, subscriptionId: data.subscriptionId }),
                        after,
                    );
                } catch (cause) {
                    reply(undefined, (cause as any).code);
                }
            } else if (data.kind === 'task-subscribe') {
                reply({ cursor: stream.cursor(), afterSequence: stream.cursor().sequence, subscriptionId: data.subscriptionId });
            } else if (data.kind === 'ack') stream.ack(data.subscriptionId, data.sequence);
            else if (data.kind === 'task-unsubscribe') {
                stream.unsubscribe(data.subscriptionId);
                reply();
            } else if (data.kind === 'call') reply();
        };
        client.connect(pair.port1);
    }
    connect();
    const job = await client.watch(jobId);
    return {
        client,
        stream,
        job,
        requests,
        connect,
        barrier: () => client.call('x', 'barrier', []),
        post: (message: object) => source.postMessage(message),
        event(sequence: number, payload: unknown, subscriptionId = token) {
            source.postMessage({
                kind: 'task-event',
                jobId,
                subscriptionId,
                cursor: cursor(sequence),
                sequence,
                channel: 'x:item:events',
                payload,
            });
        },
        token: () => token,
        snapshot(value: unknown) {
            snapshotValue = value;
        },
        end(value: any) {
            terminal = { jobId, ...value };
            source.postMessage({ kind: 'task-end', ...terminal });
        },
        close() {
            client.dispose();
            for (const port of ports) port.close();
            stream.close();
        },
    };
}

test('reconnect uses applied state cursor, deduplicates replay and rejects old subscription frames', async () => {
    const f = await recoveryFixture();
    try {
        const received: unknown[] = [];
        f.job.events.item((value) => received.push(value));
        await f.barrier();
        await f.stream.emit('x:item:events', 1);
        await f.barrier();
        const oldToken = f.token();
        f.client.disconnect();
        await f.stream.emit('x:item:events', 2);
        f.connect();
        await f.barrier();
        await f.barrier();
        f.event(1, 'duplicate');
        f.event(3, 'old connection', oldToken);
        await f.barrier();
        await f.stream.emit('x:item:events', 3);
        await f.barrier();
        expect(received).toEqual([1, 2, 3]);
        expect(f.requests.filter((item) => item.kind === 'task-resume').at(-1).after).toEqual(cursor(1));
        expect(f.job.cursor).toEqual(cursor(3));
        expect(f.requests.filter((item) => item.kind === 'call' && item.method !== 'barrier')).toEqual([]);
    } finally {
        f.close();
    }
});

test('a listener newly added during a disconnect does not inherit the old listeners replay history', async () => {
    const f = await recoveryFixture();
    try {
        const old: unknown[] = [],
            late: unknown[] = [];
        f.job.events.item((value) => old.push(value));
        await f.barrier();
        await f.stream.emit('x:item:events', 1);
        await f.barrier();
        f.client.disconnect();
        await f.stream.emit('x:item:events', 2);
        f.job.events.item((value) => late.push(value));
        f.connect();
        await f.barrier();
        await f.barrier();
        await f.barrier();
        await f.stream.emit('x:item:events', 3);
        await f.barrier();
        expect(old).toEqual([1, 2, 3]);
        expect(late).toEqual([3]);
    } finally {
        f.close();
    }
});

test('a listener exception cannot advance cursor or ACK; explicit snapshot rebuild resumes without rerunning work', async () => {
    const f = await recoveryFixture();
    try {
        let broken = true;
        const state: number[] = [];
        f.job.snapshots((value) => {
            state.splice(0, state.length, ...(value as number[]));
        });
        f.job.events.item((value) => {
            if (broken) throw new Error('apply failed');
            state.push(value as number);
        });
        await f.barrier();
        await f.stream.emit('x:item:events', 1);
        await f.barrier();
        expect(f.job.cursor).toEqual(cursor(0));
        expect(f.job.recoveryError).toMatchObject({ code: 'JOB_LISTENER_FAILED' });
        expect(f.job.state).toBe('running');
        expect(f.requests.filter((item) => item.kind === 'ack')).toEqual([]);
        broken = false;
        f.snapshot([1]);
        await f.job.recover();
        await f.stream.emit('x:item:events', 2);
        await f.barrier();
        expect(state).toEqual([1, 2]);
        expect(f.job.connection).toBe('connected');
        f.end({ state: 'succeeded', value: 2 });
        expect(await f.job.result).toBe(2);
    } finally {
        f.close();
    }
});

test('restoring a new renderer starts at zero without silently trusting a bare last sequence', async () => {
    const f = await recoveryFixture();
    try {
        await f.stream.emit('x:item:events', 1);
        await f.stream.emit('x:item:events', 2);
        const received: unknown[] = [];
        f.job.events.item((value) => received.push(value));
        await f.barrier();
        expect(received).toEqual([1, 2]);
        expect(f.requests.find((item) => item.kind === 'task-resume').after).toBeUndefined();
    } finally {
        f.close();
    }
});

test('port recovery has a finite failure exit and leaves task state distinct from connection failure', async () => {
    const client = new DirectClient(20);
    const pair = new MessageChannel();
    pair.port2.onmessage = ({ data }) => pair.port2.postMessage({ kind: 'result', id: data.id, value: { jobId, state: 'running' } });
    client.connect(pair.port1);
    try {
        const job = await client.watch(jobId);
        const states: string[] = [];
        observeJobState(job, () => states.push(job.connection));
        client.disconnect();
        await expect(job.result).rejects.toMatchObject({ code: 'PORT_NOT_READY' });
        expect(job.state).toBe('running');
        expect(states).toEqual(['reconnecting', 'failed']);
    } finally {
        client.dispose();
        pair.port2.close();
    }
});

test.each(['failed', 'cancelled'] as const)('a task that %s while disconnected returns its real terminal error', async (state) => {
    const client = new DirectClient(100);
    const first = new MessageChannel(),
        second = new MessageChannel();
    const code = state === 'failed' ? 'BUSINESS_FAILURE' : 'ABORT_ERR';
    first.port2.onmessage = ({ data }) => first.port2.postMessage({ kind: 'result', id: data.id, value: { jobId, state: 'running' } });
    second.port2.onmessage = ({ data }) =>
        second.port2.postMessage({ kind: 'result', id: data.id, value: { jobId, state, error: { code, message: code } } });
    client.connect(first.port1);
    try {
        const job = await client.watch(jobId);
        client.disconnect();
        client.connect(second.port1);
        await expect(job.result).rejects.toMatchObject({ code });
        expect(job.state).toBe(state);
        expect(job.recoveryError).toBeUndefined();
    } finally {
        client.dispose();
        first.port2.close();
        second.port2.close();
    }
});

test.each(['JOB_PROCESS_LOST', 'JOB_EXPIRED'])('unrecoverable %s is explicit and never submits a replacement task', async (code) => {
    const client = new DirectClient(100);
    const first = new MessageChannel(),
        second = new MessageChannel();
    const received: string[] = [];
    first.port2.onmessage = ({ data }) => first.port2.postMessage({ kind: 'result', id: data.id, value: { jobId, state: 'running' } });
    second.port2.onmessage = ({ data }) => {
        received.push(data.kind);
        second.port2.postMessage({ kind: 'result', id: data.id, error: { code, message: code } });
    };
    client.connect(first.port1);
    try {
        const job = await client.watch(jobId);
        client.disconnect();
        client.connect(second.port1);
        await expect(job.result).rejects.toMatchObject({ code });
        expect(job.state).toBe('running'); // No invented business failure/success.
        expect(job.connection).toBe('failed');
        expect(received).toEqual(['watch']);
    } finally {
        client.dispose();
        first.port2.close();
        second.port2.close();
    }
});

test('snapshot callback failure is explicit and does not install the returned cursor', async () => {
    const f = await recoveryFixture();
    try {
        f.job.events.item(() => {});
        await f.barrier();
        await f.stream.emit('x:item:events', 1);
        await f.barrier();
        const before = f.job.cursor;
        f.job.snapshots(() => {
            throw new Error('cannot rebuild');
        });
        f.snapshot([1]);
        const cause = await f.job.recover().catch((cause) => cause);
        expect({ code: cause?.code, requests: f.requests.map((item) => item.kind) }).toMatchObject({
            code: 'JOB_SNAPSHOT_LISTENER_FAILED',
        });
        expect(f.job.cursor).toBe(before);
        expect(f.job.connection).toBe('failed');
    } finally {
        f.close();
    }
});

test('an async listener rejection cannot masquerade as successful synchronous state application', async () => {
    const f = await recoveryFixture();
    try {
        f.job.events.item(async () => {
            throw new Error('asynchronous application failed');
        });
        await f.barrier();
        await f.stream.emit('x:item:events', 1);
        await f.barrier();
        expect(f.job.recoveryError).toMatchObject({ code: 'JOB_LISTENER_FAILED' });
        expect(f.job.cursor).toEqual(cursor(0));
        expect(f.requests.filter((item) => item.kind === 'ack')).toEqual([]);
    } finally {
        f.close();
    }
});

test('malformed saved job id becomes a typed rejection, not a synchronous hook crash', async () => {
    (globalThis as any).window = { waliIpc: undefined };
    const { recoverJob } = await import('../../src/shared/lib/ipc.ts');
    await expect(recoverJob('wali-job/%/generation/id')).rejects.toMatchObject({ code: 'INVALID_JOB_ID' });
    delete (globalThis as any).window;
});
