import { expect, test } from 'bun:test';
import { serialize } from 'node:v8';
import { TaskTable, moduleOfJob } from '../../electron/thread/task-table.ts';
import { TaskStream } from '../../electron/thread/task-stream.ts';

test('malformed utility job ids fail with a stable protocol error', () => {
    expect(() => moduleOfJob('wali-job/%/g/x')).toThrow('INVALID_JOB_ID');
});

test('terminal cache bounds count, TTL and bytes; process generation cannot alias', () => {
    let now = 0;
    const table = new TaskTable('a', 'generation', { ttl: 100, count: 2, bytes: 500 }, () => now);
    const first = table.create('run'); table.finish(first, 1);
    const second = table.create('run'); table.finish(second, 2);
    const third = table.create('run'); table.finish(third, 3);
    expect(() => table.get(first.id)).toThrow('JOB_EXPIRED');
    expect(table.get(second.id).value).toBe(2);
    now = 100;
    expect(() => table.get(third.id)).toThrow('JOB_EXPIRED');
    const huge = table.create('run'); table.finish(huge, 'x'.repeat(1000));
    expect(table.get(huge.id)).toMatchObject({ state: 'succeeded', cached: false });
    expect(() => new TaskTable('a', 'next').get(huge.id)).toThrow('JOB_PROCESS_LOST');
    const a = table.create('run'); table.finish(a, 'x'.repeat(300));
    const b = table.create('run'); table.finish(b, 'x'.repeat(300));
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
    const first = table.create('run'); table.finish(first, 'x'.repeat(100));
    const second = table.create('run'); table.finish(second, 'x'.repeat(100));
    expect(() => table.get(first.id)).toThrow('JOB_EXPIRED');
    expect(table.get(second.id).value).toBe('x'.repeat(100));
});

test('cache hits do not rescan and sort all active and completed records', () => {
    let reads = 0;
    const table = new TaskTable('a', 'generation', { ttl: 300_000, count: 100, bytes: 4 * 1024 * 1024 }, () => { reads++; return 0; });
    let last = table.create('run');
    for (let index = 0; index < 100; index++) { last = table.create('run'); table.finish(last, index); }
    reads = 0;
    expect(table.get(last.id).value).toBe(99);
    expect(reads).toBeLessThanOrEqual(2);
});

test('terminal TTL releases records without requiring another request', async () => {
    const table = new TaskTable('a', 'generation', { ttl: 20, count: 100, bytes: 4096 });
    const record = table.create('run'); table.finish(record, 1);
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(table.records.size).toBe(0);
});

test('cancelled work caches its cancellation, not a discarded oversized success value', () => {
    const table = new TaskTable('a', 'generation', { ttl: 100, count: 2, bytes: 500 });
    const record = table.create('run'); record.state = 'cancelling';
    table.finish(record, 'x'.repeat(1000));
    expect(table.get(record.id)).toMatchObject({ state: 'cancelled', cached: true, error: { code: 'ABORT_ERR' } });
    expect(table.get(record.id).value).toBeUndefined();
});

test('worker loss during cancellation is failure, not proof that cooperative cleanup completed', () => {
    const table = new TaskTable('a', 'generation');
    const record = table.create('run'); record.state = 'cancelling';
    table.finish(record, undefined, { code: 'WORKER_EXIT', message: 'worker crashed before cleanup' });
    expect(table.get(record.id)).toMatchObject({ state: 'failed', error: { code: 'WORKER_EXIT' } });
});

test('capacity is reserved before payload transfer; cancellation rejects blocked credits with AbortError', async () => {
    const stream = new TaskStream(1, 256);
    const messages: unknown[] = [];
    stream.subscribe('one', message => messages.push(message));
    const first = await stream.reserve(100);
    expect(stream.stats()).toEqual({ count: 1, bytes: 100 });
    expect(messages).toEqual([]); // reservation is metadata, not transferred event data
    const blocked = stream.reserve(100);
    stream.cancel();
    await expect(blocked).rejects.toMatchObject({ code: 'ABORT_ERR', name: 'AbortError' });
    expect(() => stream.deliver(first, serialize({ channel: 'item', payload: 1 }))).toThrow();
    expect(messages).toEqual([]);
    stream.close();
});

test('late subscribers never receive already reserved events', async () => {
    const stream = new TaskStream();
    const old: unknown[] = [], late: unknown[] = [];
    stream.subscribe('old', message => old.push(message));
    const credit = await stream.reserve(100);
    stream.subscribe('late', message => late.push(message));
    stream.deliver(credit, serialize({ channel: 'item', payload: 1 }));
    expect(old.length).toBe(1);
    expect(late.length).toBe(0);
    stream.close();
});

test('unacknowledged delivery consumes capacity; detach and cancellation unblock emit', async () => {
    const stream = new TaskStream(1, 256);
    const received: any[] = [];
    stream.subscribe('one', message => received.push(message));
    await stream.emit('item', 1);
    let completed = false;
    const waiting = stream.emit('item', 2).then(() => { completed = true; });
    await Promise.resolve();
    expect(completed).toBe(false);
    expect(stream.stats().count).toBe(1);
    stream.ack('wrong', 1);
    expect(stream.stats().count).toBe(1);
    stream.ack('one', 1);
    await waiting;
    expect(received.length).toBe(2);
    const blocked = stream.emit('item', 3);
    stream.cancel();
    await expect(blocked).rejects.toMatchObject({ code: 'ABORT_ERR' });
    stream.unsubscribe('one');
    expect(stream.stats().count).toBe(0);
});
test('byte budget counts unacknowledged deliveries and cancellation wakes blocked producers', async () => {
    const stream = new TaskStream(50, 120);
    const messages: any[] = [];
    stream.subscribe('slow', message => messages.push(message));
    await stream.emit('x', 'a'.repeat(40));
    let completed = false;
    const pending = stream.emit('x', 'b'.repeat(40)).then(() => { completed = true; });
    await Promise.resolve();
    expect(completed).toBe(false);
    expect(stream.stats().bytes).toBeGreaterThan(0);
    stream.ack('slow', messages[0].sequence);
    await pending;
    expect(messages.length).toBe(2);
    stream.unsubscribe('slow');
    expect(stream.stats().bytes).toBe(0);
});

test('a blocked event does not become history for a replacement subscription', async () => {
    const stream = new TaskStream(1);
    const late: unknown[] = [];
    stream.subscribe('same-connection', () => {});
    await stream.emit('item', 1);
    const blocked = stream.emit('item', 2);
    stream.unsubscribe('same-connection');
    stream.subscribe('same-connection', message => late.push(message));
    await blocked;
    expect(late).toEqual([]);
    stream.close();
});

test('event payload is snapshotted before waiting for a byte reservation', async () => {
    const stream = new TaskStream(1, 256);
    const received: any[] = [];
    stream.subscribe('one', message => received.push(message));
    await stream.emit('item', 1);
    const payload = { text: 'small' };
    const waiting = stream.emit('item', payload);
    payload.text = 'x'.repeat(1024);
    stream.ack('one', 1);
    await waiting;
    expect(received[1].payload.text).toBe('small');
    expect(stream.stats().bytes).toBeLessThanOrEqual(256);
    stream.close();
});

test('production count limit includes every recipient until the last ACK or detach', async () => {
    const stream = new TaskStream();
    stream.subscribe('fast', () => {});
    stream.subscribe('slow', () => {});
    for (let index = 0; index < 50; index++) await stream.emit('item', index);
    let resumed = false;
    const waiting = stream.emit('item', 50).then(() => { resumed = true; });
    for (let sequence = 1; sequence <= 50; sequence++) stream.ack('fast', sequence);
    await Promise.resolve();
    expect(stream.stats().count).toBe(50);
    expect(resumed).toBe(false);
    stream.unsubscribe('slow');
    await waiting;
    expect(stream.stats().count).toBe(1);
    stream.close();
});

test('offline events have no replay; oversize events fail', async () => {
    const stream = new TaskStream(1, 100);
    await stream.emit('item', 1);
    const received: unknown[] = [];
    stream.subscribe('one', message => received.push(message));
    expect(received).toEqual([]);
    await expect(stream.emit('item', 'x'.repeat(100))).rejects.toMatchObject({ code: 'EVENT_TOO_LARGE' });
    await stream.emit('item', 2);
    const waiting = stream.emit('item', 3);
    stream.unsubscribe('one');
    await waiting;
    expect(stream.stats()).toEqual({ count: 0, bytes: 0 });
});
