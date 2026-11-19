import { deserialize, serialize } from 'node:v8';
import type { TaskCursor } from './contract.ts';
import { TASK_EVENT_BYTES, TASK_REPLAY_BYTES, TASK_REPLAY_COUNT } from './contract.ts';
import { fail } from './task-table.ts';

type Subscriber = {
    send(message: unknown): void;
    outstanding: Set<number>;
    acknowledged: number;
    delivered: number;
    paused?: boolean;
};

/** The replay log belongs to the job. ACKs only affect one subscriber's delivery. */
export class TaskStream {
    private sequence = 0;
    private bytes = 0;
    private retained = new Map<number, Uint8Array>();
    private targets = new Map<string, Subscriber>();
    private cancelled = false;
    constructor(
        private limit = TASK_REPLAY_COUNT,
        private eventByteLimit = TASK_EVENT_BYTES,
        private jobId = 'local',
        private generation = 'local',
        private byteBudget = TASK_REPLAY_BYTES,
    ) {}

    cursor(sequence = this.sequence): TaskCursor {
        return { jobId: this.jobId, generation: this.generation, sequence };
    }

    /** A normal new listener starts at the current boundary; it does not replay. */
    subscribe(id: string, send: Subscriber['send']): number {
        const current = this.targets.get(id);
        if (current) current.send = send;
        else this.targets.set(id, { send, outstanding: new Set(), acknowledged: this.sequence, delivered: this.sequence });
        return this.sequence;
    }

    /** Observe before requesting a snapshot. Suffix data lives only in the shared bounded log. */
    prepare(id: string, send: Subscriber['send']): void {
        this.targets.set(id, { send, outstanding: new Set(), acknowledged: this.sequence, delivered: this.sequence, paused: true });
    }

    validate(after: TaskCursor): void {
        if (!after || after.jobId !== this.jobId) throw fail('INVALID_CURSOR');
        if (after.generation !== this.generation) throw fail('JOB_PROCESS_LOST');
        if (!Number.isSafeInteger(after.sequence) || after.sequence < 0 || after.sequence > this.sequence) throw fail('INVALID_CURSOR');
        const oldest = this.retained.keys().next().value ?? this.sequence + 1;
        if (after.sequence < oldest - 1) throw fail('JOB_REPLAY_EXPIRED');
    }

    /** Caller installs its boundary before invoking this synchronous ordered replay. */
    resume(id: string, send: Subscriber['send'], after: TaskCursor): void {
        this.validate(after);
        const target: Subscriber = { send, outstanding: new Set(), acknowledged: after.sequence, delivered: after.sequence };
        this.targets.set(id, target);
        for (const [sequence, data] of this.retained) {
            if (sequence > after.sequence) this.deliver(id, target, sequence, data);
        }
    }

    unsubscribe(id: string): void {
        this.targets.delete(id);
    }
    ack(id: string, sequence: number): void {
        const target = this.targets.get(id);
        if (!target?.outstanding.delete(sequence)) return;
        while (target.acknowledged < target.delivered && !target.outstanding.has(target.acknowledged + 1)) target.acknowledged++;
    }
    cancel(): void {
        this.cancelled = true;
    }
    close(): void {
        this.cancelled = true;
        this.targets.clear();
        this.retained.clear();
        this.bytes = 0;
    }
    stats() {
        return { count: this.retained.size, bytes: this.bytes };
    }

    async emit(channel: string, payload: unknown): Promise<void> {
        this.accept(serialize({ channel, payload }));
    }

    /** Takes ownership of encoded bytes received from the Worker; never transfers them out. */
    accept(data: Uint8Array): TaskCursor {
        if (this.cancelled) throw fail('ABORT_ERR');
        if (!(data instanceof Uint8Array) || data.byteLength > this.eventByteLimit) throw fail('EVENT_TOO_LARGE');
        const sequence = ++this.sequence;
        this.retained.set(sequence, data);
        this.bytes += data.byteLength;
        // 两条淘汰条件同时生效：条数上限 64、总字节上限 8 MiB。
        // 单条已经超过预算时只保留它自己，不会把刚接收的事件立刻淘汰掉。
        while (this.retained.size > this.limit || (this.bytes > this.byteBudget && this.retained.size > 1)) {
            const oldest = this.retained.keys().next().value!;
            this.bytes -= this.retained.get(oldest)!.byteLength;
            this.retained.delete(oldest);
        }
        for (const [id, target] of this.targets) this.deliver(id, target, sequence, data);
        return this.cursor();
    }

    private deliver(id: string, target: Subscriber, sequence: number, data: Uint8Array): void {
        if (this.targets.get(id) !== target || target.paused) return;
        if (target.outstanding.size >= TASK_REPLAY_COUNT) {
            this.targets.delete(id);
            try {
                target.send({ kind: 'task-recovery-needed', error: { code: 'CLIENT_TOO_SLOW' }, cursor: this.cursor(target.acknowledged) });
            } catch {
                /* The detached subscriber cannot affect acceptance or other consumers. */
            }
            return;
        }
        target.outstanding.add(sequence);
        target.delivered = sequence;
        try {
            // Each delivery owns its decoded value. Mutation cannot corrupt replay or fan-out.
            const { channel, payload } = deserialize(data);
            target.send({ kind: 'task-event', sequence, cursor: this.cursor(sequence), channel, payload });
        } catch {
            this.targets.delete(id);
        }
    }
}
