import { expect, test } from 'bun:test';
import { DirectClient } from '../../src/shared/lib/direct-client.ts';
import type { RemoteJob } from '../../electron/thread/contract.ts';

const cursor = (jobId: string, sequence = 0) => ({ jobId, generation: jobId.split('/')[2], sequence });
const streamReply = (data: any) =>
    !data.jobId
        ? undefined
        : { cursor: data.after ?? cursor(data.jobId), afterSequence: 0, subscriptionId: data.subscriptionId, hasSnapshot: false };

test('replay contract: transient port loss preserves result and automatically observes the same job', async () => {
    const jobId = 'wali-job/x/g/reconnect';
    let connectionRequests = 0;
    const client = new DirectClient(100, () => {
        connectionRequests++;
    });
    const first = new MessageChannel(),
        second = new MessageChannel();
    const requests: string[] = [];
    first.port2.onmessage = ({ data }) => {
        if (data.kind === 'watch') first.port2.postMessage({ kind: 'result', id: data.id, value: { jobId, state: 'running' } });
    };
    second.port2.onmessage = ({ data }) => {
        requests.push(data.kind);
        if (data.kind === 'watch')
            second.port2.postMessage({ kind: 'result', id: data.id, value: { jobId, state: 'succeeded', value: 42 } });
    };
    client.connect(first.port1);
    try {
        const job = await client.watch(jobId);
        const outcome = job.result.then(
            (value) => ({ value }),
            (cause) => ({ error: cause.code }),
        );
        client.disconnect();
        client.connect(second.port1);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const settled = await Promise.race([
            outcome,
            new Promise<unknown>((resolve) => {
                timer = setTimeout(() => resolve('timeout'), 200);
            }),
        ]);
        clearTimeout(timer);
        expect(settled).toEqual({ value: 42 });
        expect(connectionRequests).toBe(1);
        expect(requests.filter((kind) => kind === 'watch')).toHaveLength(1);
        expect(requests).not.toContain('call');
        expect(requests).not.toContain('abort');
        expect(job.state).toBe('succeeded');
    } finally {
        client.dispose();
        first.port2.close();
        second.port2.close();
    }
});

test('failed port creation rejects waiters now and a later use requests a fresh connection', async () => {
    let requests = 0;
    const c = new DirectClient(100, () => {
        requests++;
    });
    const failed = c.call('x', 'echo', []).catch((e) => e.code);
    c.connectionFailed();
    expect(await failed).toBe('DISCONNECTED');
    const next = c.call('x', 'echo', [5]);
    expect(requests).toBe(2);
    const pair = new MessageChannel();
    pair.port2.onmessage = ({ data }) => pair.port2.postMessage({ kind: 'result', id: data.id, value: data.args[0] });
    c.connect(pair.port1);
    expect(await next).toBe(5);
    c.disconnect();
    pair.port2.close();
});

test('simultaneous demands request one port, not two connections that replace each other', async () => {
    let requests = 0;
    const c = new DirectClient(100, () => {
        requests++;
    });
    const first = c.call('x', 'echo', [1]);
    const second = c.call('x', 'echo', [2]);
    expect(requests).toBe(1);
    const pair = new MessageChannel();
    pair.port2.onmessage = ({ data }) => pair.port2.postMessage({ kind: 'result', id: data.id, value: data.args[0] });
    c.connect(pair.port1);
    expect(await Promise.all([first, second])).toEqual([1, 2]);
    c.disconnect();
    pair.port2.close();
});

test('duplicate loss notifications do not reject new readiness waiters', async () => {
    const c = new DirectClient(100);
    const old = new MessageChannel();
    c.connect(old.port1);
    c.disconnect();
    const fresh = c.call('x', 'echo', [7]);
    c.disconnect(); // main exit signal follows the browser port-close signal
    const replacement = new MessageChannel();
    replacement.port2.onmessage = ({ data }) => replacement.port2.postMessage({ kind: 'result', id: data.id, value: data.args[0] });
    c.connect(replacement.port1);
    expect(await fresh).toBe(7);
    c.disconnect();
    old.port2.close();
    replacement.port2.close();
});

test('task acceptance creates an isolated handle; first event survives immediate subscription', async () => {
    const c = new DirectClient(100);
    const pair = new MessageChannel();
    const wire: any[] = [];
    pair.port2.onmessage = ({ data }) => {
        wire.push(data);
        if (data.kind === 'call')
            pair.port2.postMessage({ kind: 'task-accepted', id: data.id, jobId: 'wali-job/x/g/id', state: 'running' });
        if (data.kind === 'task-resume') {
            pair.port2.postMessage({ kind: 'result', id: data.id, value: streamReply(data) });
            pair.port2.postMessage({
                kind: 'task-event',
                jobId: data.jobId,
                subscriptionId: data.subscriptionId,
                cursor: cursor(data.jobId, 1),
                sequence: 1,
                channel: 'x:item:events',
                payload: 42,
            });
            pair.port2.postMessage({ kind: 'task-end', jobId: data.jobId, state: 'succeeded', value: 7 });
        }
        if (data.kind === 'abort') pair.port2.postMessage({ kind: 'result', id: data.id });
    };
    c.connect(pair.port1);
    const job = (await c.call('x', 'run', [])) as RemoteJob<number, { item: number }>;
    expect(String(job.id)).toBe('wali-job/x/g/id');
    const received: number[] = [];
    const off = job.events.item((value) => received.push(value));
    expect(await job.result).toBe(7);
    expect(received).toEqual([42]);
    await new Promise((resolve) => setTimeout(resolve, 1));
    expect(wire.some((item) => item.kind === 'ack' && item.sequence === 1)).toBe(true);
    off();
    c.disconnect();
    pair.port2.close();
});

test('ordinary results are never interpreted as task protocol envelopes', async () => {
    const client = new DirectClient();
    const pair = new MessageChannel();
    const value = { kind: 'task-accepted', jobId: 'wali-job/x/g/business', state: 'running', text: 'business data' };
    pair.port2.onmessage = ({ data }) => pair.port2.postMessage({ kind: 'result', id: data.id, value });
    client.connect(pair.port1);
    try {
        expect(await client.call('x', 'info', [])).toEqual(value);
    } finally {
        client.dispose();
        pair.port2.close();
    }
});

test('task state updates and identical callbacks keep independent subscriptions', async () => {
    const client = new DirectClient();
    const pair = new MessageChannel();
    const jobId = 'wali-job/x/g/subscriptions';
    let subscriptionId: string;
    pair.port2.onmessage = ({ data }) => {
        if (data.subscriptionId) subscriptionId = data.subscriptionId;
        if (data.kind === 'watch') pair.port2.postMessage({ kind: 'result', id: data.id, value: { jobId, state: 'queued' } });
        else if (data.id)
            pair.port2.postMessage({
                kind: 'result',
                id: data.id,
                value: data.kind === 'task-subscribe' || data.kind === 'task-resume' ? streamReply(data) : undefined,
            });
    };
    client.connect(pair.port1);
    try {
        const job = await client.watch(jobId);
        let count = 0;
        const listener = () => count++;
        const off = job.events.item(listener);
        const otherOff = job.events.item(listener);
        off();
        off();
        await client.call('x', 'barrier', []); // subscription ACK precedes future events
        pair.port2.postMessage({ kind: 'task-state', jobId, state: 'running' });
        pair.port2.postMessage({
            kind: 'task-event',
            jobId,
            subscriptionId: subscriptionId!,
            cursor: cursor(jobId, 1),
            channel: 'x:item:events',
            sequence: 1,
        });
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(job.state).toBe('running');
        expect(count).toBe(1);
        pair.port2.postMessage({ kind: 'task-state', jobId, state: 'cancelling' });
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(job.state).toBe('cancelling');
        otherOff();
    } finally {
        client.dispose();
        pair.port2.close();
    }
});

test('a fresh module subscription after disconnection requests a port', () => {
    let requests = 0;
    const client = new DirectClient(100, () => requests++);
    const pair = new MessageChannel();
    client.connect(pair.port1);
    client.disconnect();
    const off = client.subscribe('x:item:events', () => {});
    expect(requests).toBe(1);
    off();
    pair.port2.close();
});

test('module item1/item2 channels and unsubscription remain independent', async () => {
    const client = new DirectClient();
    const pair = new MessageChannel();
    pair.port2.onmessage = ({ data }) => {
        if (data.kind === 'call') pair.port2.postMessage({ kind: 'result', id: data.id });
    };
    client.connect(pair.port1);
    const first: unknown[] = [],
        second: unknown[] = [];
    const off1 = client.subscribe('a:item1:events', (value) => first.push(value));
    const off2 = client.subscribe('a:item2:events', (value) => second.push(value));
    try {
        pair.port2.postMessage({ kind: 'event', channel: 'a:item1:events', payload: 1 });
        pair.port2.postMessage({ kind: 'event', channel: 'a:item2:events', payload: 2 });
        await client.call('a', 'barrier', []);
        expect(first).toEqual([1]);
        expect(second).toEqual([2]);
        off1();
        pair.port2.postMessage({ kind: 'event', channel: 'a:item1:events', payload: 3 });
        pair.port2.postMessage({ kind: 'event', channel: 'a:item2:events', payload: 4 });
        await client.call('a', 'barrier', []);
        expect(first).toEqual([1]);
        expect(second).toEqual([2, 4]);
    } finally {
        off1();
        off2();
        client.disconnect();
        pair.port2.close();
    }
});

test('recover terminal status without replay, and distinguish uncached result from failure', async () => {
    const client = new DirectClient();
    const pair = new MessageChannel();
    pair.port2.onmessage = ({ data }) => {
        if (data.kind === 'watch')
            pair.port2.postMessage({
                kind: 'result',
                id: data.id,
                value: { jobId: data.jobId, state: 'succeeded', resultUnavailable: true },
            });
    };
    client.connect(pair.port1);
    const job = await client.watch('wali-job/x/g/old');
    expect(job.state).toBe('succeeded');
    await expect(job.result).rejects.toMatchObject({ code: 'JOB_RESULT_NOT_CACHED' });
    await expect(job.abort()).rejects.toMatchObject({ code: 'JOB_TERMINAL' });
    expect(() => job.events.item(() => {})).toThrow('JOB_TERMINAL');
    client.disconnect();
    pair.port2.close();
});

test('retained handle reconnects once and old listener cleanup cannot remove a new listener', async () => {
    const client = new DirectClient();
    const old = new MessageChannel(),
        fresh = new MessageChannel();
    const wire: any[] = [];
    for (const pair of [old, fresh])
        pair.port2.onmessage = ({ data }) => {
            if (pair === fresh) wire.push(data);
            if (data.id)
                pair.port2.postMessage({
                    kind: 'result',
                    id: data.id,
                    value: data.kind === 'watch' ? { jobId: data.jobId, state: 'running' } : streamReply(data),
                });
        };
    try {
        client.connect(old.port1);
        const before = await client.watch('wali-job/x/g/live');
        const off = before.events.item(() => {});
        client.disconnect();
        client.connect(fresh.port1);
        const after = await client.watch(before.id);
        const detach = after.events.item(() => {});
        off();
        await client.call('x', 'barrier', []);
        expect(wire.filter((message) => message.kind === 'task-unsubscribe')).toEqual([]);
        expect(before).toBe(after);
        expect(wire.filter((message) => message.kind === 'call' && message.method !== 'barrier')).toEqual([]);
        expect(wire.filter((message) => message.kind === 'abort')).toEqual([]);
        detach();
    } finally {
        client.dispose();
        old.port2.close();
        fresh.port2.close();
    }
});

test('task subscription rejection is exposed instead of silently dropping the stream', async () => {
    const client = new DirectClient();
    const pair = new MessageChannel();
    pair.port2.onmessage = ({ data }) => {
        if (data.kind === 'watch') pair.port2.postMessage({ kind: 'result', id: data.id, value: { jobId: data.jobId, state: 'running' } });
        else if (data.kind === 'task-resume')
            pair.port2.postMessage({ kind: 'result', id: data.id, error: { code: 'SUBSCRIBE_DENIED', message: 'denied' } });
    };
    client.connect(pair.port1);
    try {
        const job = await client.watch('wali-job/x/g/live');
        job.events.item(() => {});
        const outcome = await Promise.race([
            job.result.catch((error) => error.code),
            new Promise((resolve) => setTimeout(() => resolve('pending'), 50)),
        ]);
        expect(outcome).toBe('pending');
        expect(job.recoveryError).toMatchObject({ code: 'SUBSCRIBE_DENIED' });
        expect(job.state).toBe('running');
        pair.port2.postMessage({ kind: 'task-end', jobId: job.id, state: 'succeeded', value: 42 });
        expect(await job.result).toBe(42);
    } finally {
        client.dispose();
        pair.port2.close();
    }
});

test('port results pair by id, listeners detach, replacement rejects old calls', async () => {
    const c = new DirectClient(30);
    const pair = new MessageChannel();
    pair.port2.onmessage = ({ data }) => {
        if (data.kind === 'call' && data.method !== 'hang') pair.port2.postMessage({ kind: 'result', id: data.id, value: data.args[0] });
    };
    c.connect(pair.port1);
    expect(await c.call('x', 'echo', [42])).toBe(42);
    let count = 0;
    const off = c.subscribe('x:tick:events', () => count++);
    pair.port2.postMessage({ kind: 'event', channel: 'x:tick:events', payload: 1 });
    await new Promise((r) => setTimeout(r, 10));
    off();
    pair.port2.postMessage({ kind: 'event', channel: 'x:tick:events', payload: 2 });
    await new Promise((r) => setTimeout(r, 10));
    expect(count).toBe(1);
    const pending = c.call('x', 'hang', []).catch((e) => e.code);
    await new Promise((r) => setTimeout(r, 1));
    c.disconnect();
    expect(await pending).toBe('DISCONNECTED');
    await expect(c.call('x', 'echo', [])).rejects.toMatchObject({ code: 'PORT_NOT_READY' });
    pair.port2.close();
});
