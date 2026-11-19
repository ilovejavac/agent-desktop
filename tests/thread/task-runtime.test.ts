import { expect, test } from 'bun:test';
import { serialize } from 'node:v8';
import { moduleOfJob, TaskTable } from '../../electron/thread/task-table.ts';
import { TaskStream } from '../../electron/thread/task-stream.ts';

test('cursor replay validates identity, eviction and ordering without draining the log', async () => {
    const stream = new TaskStream();
    const beginning = stream.cursor();
    for (let index = 0; index < 69; index++) await stream.emit('item', index);
    const after = { ...beginning, sequence: 5 };
    const first: any[] = [],
        second: any[] = [];
    stream.resume('first', (message) => first.push(message), after);
    stream.resume('second', (message) => second.push(message), after);
    expect(first.map((event) => event.sequence)).toEqual(Array.from({ length: 64 }, (_, i) => i + 6));
    expect(second.map((event) => event.payload)).toEqual(Array.from({ length: 64 }, (_, i) => i + 5));
    expect(() => stream.resume('evicted', () => {}, beginning)).toThrow('JOB_REPLAY_EXPIRED');
    expect(() => stream.resume('future', () => {}, { ...after, sequence: 70 })).toThrow('INVALID_CURSOR');
    expect(() => stream.resume('wrong', () => {}, { ...after, jobId: 'another' })).toThrow('INVALID_CURSOR');
    expect(() => stream.resume('generation', () => {}, { ...after, generation: 'old' })).toThrow('JOB_PROCESS_LOST');
    stream.ack('first', 6);
    stream.unsubscribe('second');
    expect(stream.stats().count).toBe(64);
    stream.close();
});

test('slow subscriber is closed once while a fast subscriber and producer keep progressing', async () => {
    const stream = new TaskStream();
    const slow: any[] = [],
        fast: any[] = [];
    stream.subscribe('slow', (event) => slow.push(event));
    stream.subscribe('fast', (event: any) => {
        fast.push(event);
        stream.ack('fast', event.sequence);
    });
    for (let index = 0; index < 150; index++) await stream.emit('item', index);
    expect(fast.map((event) => event.payload)).toEqual(Array.from({ length: 150 }, (_, i) => i));
    expect(slow.filter((event) => event.kind === 'task-event')).toHaveLength(64);
    expect(slow.filter((event) => event.kind === 'task-recovery-needed')).toMatchObject([
        { error: { code: 'CLIENT_TOO_SLOW' }, cursor: { sequence: 0 } },
    ]);
    expect(stream.stats().count).toBe(64);
    stream.close();
});

test('accepted bytes replay original values independently of source and recipient mutation', async () => {
    const stream = new TaskStream();
    const before = stream.cursor();
    const payload = { bytes: new Uint8Array([1, 2, 3]), text: 'original' };
    const accepted = stream.emit('item', payload);
    payload.bytes.fill(9);
    payload.text = 'changed';
    await accepted;
    stream.resume(
        'mutating',
        (event: any) => {
            event.payload.bytes.fill(8);
            event.payload.text = 'recipient';
        },
        before,
    );
    const replay: any[] = [];
    stream.resume('other', (event) => replay.push(event), before);
    expect(replay[0].payload).toEqual({ bytes: new Uint8Array([1, 2, 3]), text: 'original' });
    expect(replay[0].cursor).toEqual({ ...before, sequence: 1 });
    stream.close();
});

test('replay contract: offline jobs independently retain their latest 64 accepted events', async () => {
    const a = new TaskStream(),
        b = new TaskStream();
    try {
        for (let index = 0; index < 120; index++) await a.emit('item', index);
        await b.emit('item', 'B');
        expect(a.stats().count).toBe(64);
        expect(b.stats().count).toBe(1);
        a.unsubscribe('absent');
        expect(a.stats().count).toBe(64);
    } finally {
        a.close();
        b.close();
    }
});

test('replay contract: emit finishes without a slow consumer ACK', async () => {
    const stream = new TaskStream();
    let accepted = 0;
    stream.subscribe('slow', () => {});
    const producing = (async () => {
        for (let index = 0; index < 150; index++) {
            await stream.emit('item', index);
            accepted++;
        }
    })();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        await Promise.race([
            producing,
            new Promise<void>((resolve) => {
                timer = setTimeout(resolve, 100);
            }),
        ]);
        expect(accepted).toBe(150);
        expect(stream.stats().count).toBe(64);
    } finally {
        clearTimeout(timer);
        stream.cancel();
        await producing.catch(() => {});
        stream.close();
    }
});

test('replay contract: 256 KiB encoded event is accepted, one byte more is rejected', async () => {
    const stream = new TaskStream();
    const limit = 256 * 1024;
    const overhead = serialize({ channel: 'item', payload: new Uint8Array(limit) }).byteLength - limit;
    const payload = new Uint8Array(limit - overhead);
    expect(serialize({ channel: 'item', payload }).byteLength).toBe(limit);
    try {
        await stream.emit('item', payload);
        await expect(stream.emit('item', new Uint8Array(payload.length + 1))).rejects.toMatchObject({ code: 'EVENT_TOO_LARGE' });
        expect(stream.stats()).toEqual({ count: 1, bytes: limit });
    } finally {
        stream.close();
    }
});

test('replay contract: 重放窗口按 8 MiB 字节预算淘汰，大事件留不满 64 条', async () => {
    const stream = new TaskStream();
    const limit = 256 * 1024;
    const overhead = serialize({ channel: 'item', payload: new Uint8Array(limit) }).byteLength - limit;
    const payload = new Uint8Array(limit - overhead);
    try {
        for (let index = 0; index < 40; index++) await stream.emit('item', payload);
        // 8 MiB / 256 KiB = 32 条
        expect(stream.stats()).toEqual({ count: 32, bytes: 8 * 1024 * 1024 });
    } finally {
        stream.close();
    }
});

test('replay contract: retained event budget has no aggregate 256 KiB cap', async () => {
    const stream = new TaskStream();
    try {
        for (let index = 0; index < 4; index++) await stream.emit('item', new Uint8Array(200 * 1024));
        expect(stream.stats().count).toBe(4);
        expect(stream.stats().bytes).toBeGreaterThan(256 * 1024);
        stream.close();
        expect(stream.stats()).toEqual({ count: 0, bytes: 0 });
    } finally {
        stream.close();
    }
});

test('malformed utility job ids fail with a stable protocol error', () => {
    expect(() => moduleOfJob('wali-job/%/g/x')).toThrow('INVALID_JOB_ID');
});

test('terminal cache bounds count, TTL and bytes; process generation cannot alias', () => {
    let now = 0;
    const table = new TaskTable('a', 'generation', { ttl: 100, count: 2, bytes: 500 }, () => now);
    const first = table.create('run');
    table.finish(first, 1);
    const second = table.create('run');
    table.finish(second, 2);
    const third = table.create('run');
    table.finish(third, 3);
    expect(() => table.get(first.id)).toThrow('JOB_EXPIRED');
    expect(table.get(second.id).value).toBe(2);
    now = 100;
    expect(() => table.get(third.id)).toThrow('JOB_EXPIRED');
    const huge = table.create('run');
    table.finish(huge, 'x'.repeat(1000));
    expect(table.get(huge.id)).toMatchObject({ state: 'succeeded', cached: false });
    expect(() => new TaskTable('a', 'next').get(huge.id)).toThrow('JOB_PROCESS_LOST');
    const a = table.create('run');
    table.finish(a, 'x'.repeat(300));
    const b = table.create('run');
    table.finish(b, 'x'.repeat(300));
    expect(() => table.get(a.id)).toThrow('JOB_EXPIRED');
});
test('oversized terminal errors do not remain resident in a bounded cache', () => {
    const table = new TaskTable('a', 'generation', { ttl: 100, count: 2, bytes: 500 });
    const record = table.create('run');
    table.finish(record, undefined, { code: 'FAIL', message: 'x'.repeat(10_000) });
    expect(table.get(record.id).state).toBe('failed');
    expect(table.get(record.id).cached).toBe(false);
    expect(table.get(record.id).error?.message?.length ?? 0).toBeLessThan(500);
});

test('cache byte accounting includes retained identity and state, not only values', () => {
    const table = new TaskTable('a', 'generation', { ttl: 1000, count: 100, bytes: 400 });
    const first = table.create('run');
    table.finish(first, 'x'.repeat(100));
    const second = table.create('run');
    table.finish(second, 'x'.repeat(100));
    expect(() => table.get(first.id)).toThrow('JOB_EXPIRED');
    expect(table.get(second.id).value).toBe('x'.repeat(100));
});

test('cache hits do not rescan and sort all active and completed records', () => {
    let reads = 0;
    const table = new TaskTable('a', 'generation', { ttl: 300_000, count: 100, bytes: 4 * 1024 * 1024 }, () => {
        reads++;
        return 0;
    });
    let last = table.create('run');
    for (let index = 0; index < 100; index++) {
        last = table.create('run');
        table.finish(last, index);
    }
    reads = 0;
    expect(table.get(last.id).value).toBe(99);
    expect(reads).toBeLessThanOrEqual(2);
});

test('terminal TTL releases records without requiring another request', async () => {
    const table = new TaskTable('a', 'generation', { ttl: 20, count: 100, bytes: 4096 });
    const record = table.create('run');
    table.finish(record, 1);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(table.records.size).toBe(0);
});

test('cancelled work caches its cancellation, not a discarded oversized success value', () => {
    const table = new TaskTable('a', 'generation', { ttl: 100, count: 2, bytes: 500 });
    const record = table.create('run');
    record.state = 'cancelling';
    table.finish(record, 'x'.repeat(1000));
    expect(table.get(record.id)).toMatchObject({ state: 'cancelled', cached: true, error: { code: 'ABORT_ERR' } });
    expect(table.get(record.id).value).toBeUndefined();
});

test('worker loss during cancellation is failure, not proof that cooperative cleanup completed', () => {
    const table = new TaskTable('a', 'generation');
    const record = table.create('run');
    record.state = 'cancelling';
    table.finish(record, undefined, { code: 'WORKER_EXIT', message: 'worker crashed before cleanup' });
    expect(table.get(record.id)).toMatchObject({ state: 'failed', error: { code: 'WORKER_EXIT' } });
});

test('normal listeners start after accepted history; unsubscribing does not release the window', async () => {
    const stream = new TaskStream();
    await stream.emit('item', 'old');
    const received: any[] = [];
    expect(stream.subscribe('one', (event) => received.push(event))).toBe(1);
    await stream.emit('item', 'new');
    expect(received.map((event) => event.payload)).toEqual(['new']);
    stream.ack('one', 2);
    stream.unsubscribe('one');
    expect(stream.stats().count).toBe(2);
    stream.close();
    expect(stream.stats()).toEqual({ count: 0, bytes: 0 });
});

test('cancellation rejects future acceptance without masquerading as a consumer credit wait', async () => {
    const stream = new TaskStream();
    const received: any[] = [];
    stream.subscribe('one', (event) => received.push(event));
    await stream.emit('item', 1);
    stream.cancel();
    await expect(stream.emit('item', 2)).rejects.toMatchObject({ code: 'ABORT_ERR', name: 'AbortError' });
    expect(received.map((event) => event.payload)).toEqual([1]);
    stream.close();
    expect(stream.stats()).toEqual({ count: 0, bytes: 0 });
});

test('concurrent emits are accepted in invocation order without a new entry count rejection', async () => {
    const stream = new TaskStream();
    const before = stream.cursor();
    await Promise.all(Array.from({ length: 150 }, (_, index) => stream.emit('item', index)));
    const received: any[] = [];
    stream.resume('replay', (event) => received.push(event), { ...before, sequence: 86 });
    expect(received.map((event) => event.payload)).toEqual(Array.from({ length: 64 }, (_, i) => i + 86));
    stream.close();
});
