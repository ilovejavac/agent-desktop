import { AsyncLocalStorage } from 'node:async_hooks';
import { serialize } from 'node:v8';
import type { SnapshotCapture, SnapshotSource } from './contract.ts';

export interface EncodedSnapshot {
    sequence: number;
    data: Uint8Array;
}
export interface Execution {
    id: number;
    jobId: string;
    signal: AbortSignal;
    sequence: number;
    closed: boolean;
}
export const executionContext = new AsyncLocalStorage<Execution>();
/** 当前正在执行的业务模块名。一个 worker 会按需加载多个模块，emit 必须知道自己是哪个模块。 */
export const moduleContext = new AsyncLocalStorage<string>();

/** The Worker owns the reader; neither Utility nor the terminal cache owns business state. */
export function snapshotSource(execution: Execution) {
    let reader: (() => SnapshotCapture<unknown> | Promise<SnapshotCapture<unknown>>) | undefined;
    const captures = new WeakMap<SnapshotCapture<unknown>, EncodedSnapshot>();
    const assertLive = () => {
        if (execution.closed) throw Object.assign(new Error('JOB_TERMINAL'), { code: 'JOB_TERMINAL' });
    };
    const source: SnapshotSource<unknown> = {
        provide(read) {
            assertLive();
            reader = read;
        },
        capture(value) {
            assertLive();
            const sequence = execution.sequence;
            const data = Uint8Array.from(serialize(value));
            if (execution.sequence !== sequence)
                throw Object.assign(new Error('JOB_SNAPSHOT_INCONSISTENT'), { code: 'JOB_SNAPSHOT_INCONSISTENT' });
            const captured = {} as SnapshotCapture<unknown>;
            captures.set(captured, { sequence, data });
            return captured;
        },
    };
    return {
        source,
        async read(): Promise<EncodedSnapshot> {
            assertLive();
            if (!reader) throw Object.assign(new Error('JOB_SNAPSHOT_UNAVAILABLE'), { code: 'JOB_SNAPSHOT_UNAVAILABLE' });
            const captured = await executionContext.run(execution, reader);
            assertLive();
            const result = captures.get(captured);
            if (!result) throw Object.assign(new Error('JOB_SNAPSHOT_INCONSISTENT'), { code: 'JOB_SNAPSHOT_INCONSISTENT' });
            return result;
        },
        close() {
            reader = undefined;
            execution.closed = true;
        },
    };
}
