import { randomUUID } from 'node:crypto';
import { serialize } from 'node:v8';
import type { JobState } from './contract.ts';

export const fail = (code: string) => Object.assign(new Error(code), { code, name: code === 'ABORT_ERR' ? 'AbortError' : 'Error' });
export const terminal = (state: JobState) => ['succeeded', 'failed', 'cancelled'].includes(state);
export interface TaskRecord {
    id: string;
    method: string;
    state: JobState;
    execution: number;
    value?: unknown;
    error?: { code: string; message: string };
    cached: boolean;
    ended?: number;
    bytes: number;
}
export function moduleOfJob(id: string): string {
    const parts = id.split('/');
    if (parts.length !== 4 || parts[0] !== 'wali-job') throw fail('INVALID_JOB_ID');
    try {
        return decodeURIComponent(parts[1]);
    } catch {
        throw fail('INVALID_JOB_ID');
    }
}
/** Utility-owned identity and terminal cache. Never persists events. */
export class TaskTable {
    readonly records = new Map<string, TaskRecord>();
    private completed = new Map<string, TaskRecord>();
    private cachedBytes = 0;
    private expiry?: ReturnType<typeof setTimeout>;
    private expiryAt?: number;
    constructor(
        readonly group: string,
        readonly generation: string,
        private options = { ttl: 300_000, count: 100, bytes: 4 * 1024 * 1024 },
        private now = () => performance.now(),
    ) {}
    create(method: string): TaskRecord {
        const id = `wali-job/${encodeURIComponent(this.group)}/${this.generation}/${randomUUID()}`;
        if (this.records.has(id)) throw fail('JOB_EXISTS');
        const record: TaskRecord = { id, method, state: 'queued', execution: 0, cached: true, bytes: 0 };
        this.records.set(id, record);
        return record;
    }
    get(id: string): TaskRecord {
        if (moduleOfJob(id) !== this.group) throw fail('JOB_WRONG_MODULE');
        if (id.split('/')[2] !== this.generation) throw fail('JOB_PROCESS_LOST');
        this.prune();
        const record = this.records.get(id);
        if (!record) throw fail('JOB_EXPIRED');
        return record;
    }
    finish(record: TaskRecord, value: unknown, error?: { code: string; message: string }): void {
        if (this.records.get(record.id) !== record || terminal(record.state)) return;
        const cancelled = record.state === 'cancelling' && (!error || error.code === 'ABORT_ERR');
        record.state = cancelled ? 'cancelled' : error ? 'failed' : 'succeeded';
        if (record.state !== 'succeeded') value = undefined;
        record.error = record.state === 'cancelled' ? { code: 'ABORT_ERR', message: 'Task cancelled' } : error;
        record.ended = this.now();
        record.value = value;
        try {
            record.bytes = serialize({ ...record, bytes: undefined }).byteLength;
        } catch {
            record.bytes = this.options.bytes + 1;
        }
        record.cached = record.bytes <= this.options.bytes;
        if (!record.cached) {
            record.value = undefined;
            record.error = undefined;
            record.bytes = serialize({ ...record, bytes: undefined }).byteLength;
        }
        this.completed.set(record.id, record); // Map insertion order is completion order, not submission order.
        this.cachedBytes += record.bytes;
        this.prune();
    }
    private prune(): void {
        const now = this.now();
        for (const record of this.completed.values()) {
            if (
                now - record.ended! < this.options.ttl &&
                this.completed.size <= this.options.count &&
                this.cachedBytes <= this.options.bytes
            )
                break;
            this.records.delete(record.id);
            this.completed.delete(record.id);
            this.cachedBytes -= record.bytes;
        }
        const oldest = this.completed.values().next().value;
        const deadline = oldest ? oldest.ended! + this.options.ttl : undefined;
        if (deadline === this.expiryAt) return;
        clearTimeout(this.expiry);
        this.expiryAt = deadline;
        if (deadline !== undefined) {
            this.expiry = setTimeout(
                () => {
                    this.expiryAt = undefined;
                    this.prune();
                },
                Math.max(1, deadline - now),
            );
            this.expiry.unref?.();
        }
    }
}
