import { deserialize, serialize } from 'node:v8';
import { fail } from './task-table.ts';

type Subscriber = { send(message: unknown): void };
/** Credits cover reserved and delivered-but-unacknowledged data, not just a local array. */
export class TaskStream {
    private sequence = 0;
    private bytes = 0;
    private inflight = new Map<number, { bytes: number; targets: Map<string, Subscriber>; delivered: boolean }>();
    private targets = new Map<string, Subscriber>();
    private waiting = new Set<() => void>();
    private cancelled = false;
    constructor(private limit = 50, private byteLimit = 256 * 1024) {}
    subscribe(id: string, send: Subscriber['send']) {
        const current = this.targets.get(id);
        if (current) current.send = send;
        else this.targets.set(id, { send });
        return this.sequence;
    }
    unsubscribe(id: string) {
        this.targets.delete(id);
        for (const [sequence, item] of this.inflight) if (item.targets.delete(id) && !item.targets.size) this.release(sequence);
        this.wake();
    }
    ack(id: string, sequence: number) {
        const item = this.inflight.get(sequence);
        if (item?.delivered && item.targets.delete(id) && !item.targets.size) this.release(sequence);
    }
    private release(sequence: number) {
        const item = this.inflight.get(sequence);
        if (!item) return;
        this.bytes -= item.bytes; this.inflight.delete(sequence); this.wake();
    }
    private wake() { for (const resolve of this.waiting) resolve(); this.waiting.clear(); }
    cancel() { this.cancelled = true; this.wake(); }
    close() { for (const id of this.targets.keys()) this.unsubscribe(id); }
    stats() { return { count: this.inflight.size, bytes: this.bytes }; }
    async emit(channel: string, payload: unknown): Promise<void> {
        const data = serialize({ channel, payload });
        const credit = await this.reserve(data.byteLength);
        this.deliver(credit, data);
    }
    /** Snapshot recipients at enqueue time. A re-subscription is not the old subscription. */
    async reserve(bytes: number): Promise<number | undefined> {
        if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > this.byteLimit) throw fail('EVENT_TOO_LARGE');
        // Assign at enqueue time, before waiting: a late listener excludes blocked events too.
        const sequence = ++this.sequence;
        const targets = new Map(this.targets);
        for (;;) {
            if (this.cancelled) throw fail('ABORT_ERR');
            for (const [id, target] of targets) if (this.targets.get(id) !== target) targets.delete(id);
            if (!targets.size) return;
            if (this.inflight.size < this.limit && this.bytes + bytes <= this.byteLimit) break;
            await new Promise<void>(resolve => this.waiting.add(resolve));
        }
        this.inflight.set(sequence, { bytes, targets, delivered: false });
        this.bytes += bytes;
        return sequence;
    }
    deliver(sequence: number | undefined, data: Uint8Array): void {
        if (this.cancelled) throw fail('ABORT_ERR');
        const item = sequence === undefined ? undefined : this.inflight.get(sequence);
        if (!item || item.delivered) return;
        if (data.byteLength > item.bytes) { this.release(sequence!); throw fail('EVENT_CREDIT_EXCEEDED'); }
        const { channel, payload } = deserialize(data);
        item.delivered = true;
        for (const [id, target] of item.targets) {
            try { target.send({ kind: 'task-event', sequence, channel, payload }); }
            catch { this.unsubscribe(id); }
        }
    }
}
