import type { JobConnectionState, JobState, RemoteJob, TaskCursor } from '~/electron/thread/contract.ts';

type Listener = (payload: unknown) => void;
type TaskListener = { apply: Listener; after: number; pendingBoundary?: boolean };
const stateListeners = new WeakMap<RemoteJob, Set<() => void>>();
/** Task state and stream recovery notifications, with no extra wire subscription. */
export function observeJobState(job: RemoteJob, listener: () => void): () => void {
    const listeners = stateListeners.get(job);
    if (!listeners) return () => {};
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
const error = (code: string, message = code) => Object.assign(new Error(message), { code });
const codeOf = (cause: unknown): string | undefined => (cause as { code?: string } | null)?.code;
function applySynchronously(invoke: () => unknown): void {
    const returned = invoke();
    if (returned && typeof (returned as PromiseLike<unknown>).then === 'function') {
        void Promise.resolve(returned).catch(() => {});
        throw new Error('Task listeners must apply business state synchronously');
    }
}
interface JobData {
    jobId: string;
    state: JobState;
    value?: unknown;
    error?: { code: string; message: string };
    resultUnavailable?: boolean;
}
interface LocalJob {
    id: string;
    state: JobState;
    connection: JobConnectionState;
    recoveryError?: Error;
    cursor?: TaskCursor;
    listeners: Map<string, Set<TaskListener>>;
    snapshots: Set<(value: unknown, cursor: TaskCursor) => void>;
    resolve(value: unknown): void;
    reject(reason: unknown): void;
    handle: RemoteJob;
    initial: boolean;
    subscriptionId?: string;
    operation: number;
    recovery?: Promise<void>;
    slowRecoveries: number;
}

/** One renderer-to-module connection; reconnect observes existing jobs or live connection subscribers. */
export class DirectClient {
    private port?: MessagePort;
    private connectionRequested = false;
    private disposed = false;
    private sequence = 0;
    private pending = new Map<
        number,
        { resolve(value: any): void; reject(reason: unknown): void; timer?: ReturnType<typeof setTimeout> }
    >();
    private listeners = new Map<string, Set<Listener>>();
    private connectionListeners = new Set<(connected: boolean) => void>();
    private jobs = new Map<string, LocalJob>();
    private waiters = new Set<{ resolve(port: MessagePort): void; reject(reason: unknown): void }>();
    private reconnectTimer?: ReturnType<typeof setTimeout>;
    private observerReconnectTimer?: ReturnType<typeof setTimeout>;
    private observerReconnectAttempts = 0;
    private hasConnected = false;
    constructor(
        private readyTimeoutMs = 10_000,
        private reconnect: () => void = () => {},
    ) {}

    get connected(): boolean {
        return this.port !== undefined;
    }
    observeConnection(listener: (connected: boolean) => void): () => void {
        if (this.disposed) return () => {};
        this.connectionListeners.add(listener);
        this.ensureConnected();
        return () => {
            this.connectionListeners.delete(listener);
            if (this.connectionListeners.size) return;
            clearTimeout(this.observerReconnectTimer);
            this.observerReconnectTimer = undefined;
            this.observerReconnectAttempts = 0;
        };
    }
    ensureConnected(): void {
        if (this.disposed || this.port || this.connectionRequested) return;
        this.connectionRequested = true;
        this.reconnect();
    }
    connect(port: MessagePort): void {
        if (this.port) this.loseConnection(false);
        this.connectionRequested = false;
        this.hasConnected = true;
        this.observerReconnectAttempts = 0;
        clearTimeout(this.observerReconnectTimer);
        this.observerReconnectTimer = undefined;
        this.port = port;
        port.onmessage = ({ data }) => {
            if (this.port !== port) return;
            if (data?.kind === 'event') {
                for (const listener of [...(this.listeners.get(data.channel) ?? [])]) {
                    try {
                        listener(data.payload);
                    } catch (cause) {
                        console.error('[thread:event]', cause);
                    }
                }
            } else if (data?.kind === 'task-event') this.applyEvent(port, data);
            else if (data?.kind === 'task-recovery-needed') {
                const job = this.jobs.get(data.jobId);
                if (!job || job.subscriptionId !== data.subscriptionId) return;
                if (job.slowRecoveries++ >= 1) this.failRecovery(job, error('CLIENT_TOO_SLOW'));
                else void this.resume(job, false).catch(() => {});
            } else if (data?.kind === 'task-state') {
                const job = this.jobs.get(data.jobId);
                if (job && job.state !== data.state) {
                    job.state = data.state;
                    this.notify(job);
                }
            } else if (data?.kind === 'task-end') {
                const job = this.jobs.get(data.jobId);
                if (job) this.finish(job, data);
            } else if (data?.kind === 'result' || data?.kind === 'task-accepted') {
                const pending = this.pending.get(data.id);
                if (!pending) return;
                clearTimeout(pending.timer);
                this.pending.delete(data.id);
                if (data.error) pending.reject(error(data.error.code, data.error.message));
                else pending.resolve(data.kind === 'task-accepted' ? this.makeJob(data) : data.value);
            }
        };
        const lost = () => {
            if (this.port === port) this.disconnect();
        };
        port.onmessageerror = lost;
        port.addEventListener('close', lost);
        port.start();
        for (const channel of this.listeners.keys()) port.postMessage({ kind: 'subscribe', channel });
        for (const waiter of this.waiters) waiter.resolve(port);
        this.waiters.clear();
        for (const job of this.jobs.values()) if (job.connection === 'reconnecting') void this.reobserve(job, port);
        this.notifyConnection(true);
    }

    private validCursor(job: LocalJob, cursor: TaskCursor): boolean {
        return (
            cursor?.jobId === job.id &&
            cursor.generation === job.id.split('/')[2] &&
            Number.isSafeInteger(cursor.sequence) &&
            cursor.sequence >= 0
        );
    }
    private applyEvent(port: MessagePort, data: any): void {
        const job = this.jobs.get(data.jobId);
        if (!job || job.subscriptionId !== data.subscriptionId || job.connection !== 'connected') return;
        const cursor: TaskCursor = data.cursor;
        if (!this.validCursor(job, cursor) || cursor.sequence !== data.sequence) {
            this.failRecovery(job, error('INVALID_CURSOR'));
            return;
        }
        const after = job.cursor?.sequence;
        if (after === undefined) {
            this.failRecovery(job, error('JOB_STATE_MISSING'));
            return;
        }
        if (cursor.sequence <= after) return;
        if (cursor.sequence !== after + 1) {
            this.failRecovery(job, error('JOB_STREAM_GAP'));
            return;
        }
        try {
            for (const listener of [...(job.listeners.get(data.channel) ?? [])])
                if (cursor.sequence > listener.after) applySynchronously(() => listener.apply(data.payload));
        } catch (cause) {
            this.failRecovery(job, error('JOB_LISTENER_FAILED', cause instanceof Error ? cause.message : String(cause)));
            return; // Never advance the applied cursor or ACK a failed business application.
        }
        job.cursor = cursor;
        port.postMessage({ kind: 'ack', jobId: job.id, subscriptionId: job.subscriptionId, sequence: cursor.sequence });
    }
    private notify(job: LocalJob): void {
        for (const listener of [...(stateListeners.get(job.handle) ?? [])]) {
            try {
                listener();
            } catch (cause) {
                console.error('[thread:task-state]', cause);
            }
        }
    }
    private finish(job: LocalJob, data: JobData): void {
        job.state = data.state;
        job.operation++;
        job.recovery = undefined;
        if (data.resultUnavailable) job.reject(error('JOB_RESULT_NOT_CACHED'));
        else if (data.error) job.reject(error(data.error.code, data.error.message));
        else job.resolve(data.value);
        if (!job.recoveryError) job.connection = 'connected';
        this.notify(job);
        job.listeners.clear();
        job.snapshots.clear();
        stateListeners.delete(job.handle);
        this.jobs.delete(job.id);
        this.clearReconnectDeadline();
    }
    private failRecovery(job: LocalJob, cause: unknown, resultLost = false): void {
        if (this.jobs.get(job.id) !== job) return;
        job.connection = 'failed';
        job.recoveryError = cause instanceof Error ? cause : new Error(String(cause));
        job.operation++;
        job.recovery = undefined;
        this.unsubscribeWire(job);
        this.notify(job);
        if (resultLost) {
            job.reject(job.recoveryError);
            job.listeners.clear();
            job.snapshots.clear();
            stateListeners.delete(job.handle);
            this.jobs.delete(job.id);
        }
        this.clearReconnectDeadline();
    }
    private unsubscribeWire(job: LocalJob): void {
        const subscriptionId = job.subscriptionId,
            port = this.port;
        job.subscriptionId = undefined;
        if (subscriptionId && port) void this.requestOn(port, 'task-unsubscribe', { jobId: job.id, subscriptionId }, true).catch(() => {});
    }
    private clearReconnectDeadline(): void {
        if ([...this.jobs.values()].some((job) => job.connection === 'reconnecting' || job.connection === 'recovering')) return;
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = undefined;
    }
    private async reobserve(job: LocalJob, port: MessagePort): Promise<void> {
        const operation = ++job.operation;
        job.connection = 'recovering';
        this.notify(job);
        try {
            const data: JobData = await this.requestOn(port, 'watch', { jobId: job.id }, true);
            if (this.port !== port || job.operation !== operation || this.jobs.get(job.id) !== job) return;
            if (this.isTerminal(data.state)) {
                this.finish(job, data);
                return;
            }
            job.state = data.state;
            if (job.listeners.size || job.snapshots.size) await this.resume(job, false);
            else {
                job.connection = 'connected';
                this.notify(job);
                this.clearReconnectDeadline();
            }
        } catch (cause) {
            if (this.port !== port || job.operation !== operation || this.jobs.get(job.id) !== job) return;
            this.failRecovery(job, cause, true);
        }
    }
    private resume(job: LocalJob, forceSnapshot: boolean): Promise<void> {
        if (job.recovery) return job.recovery;
        const operation = ++job.operation;
        const subscriptionId = crypto.randomUUID();
        job.subscriptionId = subscriptionId;
        job.connection = 'recovering';
        job.recoveryError = undefined;
        this.notify(job);
        const recovery = (async () => {
            const port = await this.ready();
            const data = await this.requestOn(
                port,
                'task-resume',
                { jobId: job.id, subscriptionId, after: forceSnapshot ? undefined : job.cursor, snapshot: forceSnapshot },
                true,
            );
            if (this.port !== port || job.operation !== operation || this.jobs.get(job.id) !== job) return;
            if (!this.validCursor(job, data.cursor) || data.subscriptionId !== subscriptionId) throw error('INVALID_CURSOR');
            if (data.hasSnapshot) {
                if (!job.snapshots.size) throw error('JOB_SNAPSHOT_HANDLER_REQUIRED');
                try {
                    for (const listener of [...job.snapshots]) applySynchronously(() => listener(data.snapshot, data.cursor));
                } catch (cause) {
                    throw error('JOB_SNAPSHOT_LISTENER_FAILED', cause instanceof Error ? cause.message : String(cause));
                }
                // Snapshot replaced current state; each retained listener now follows its actual cut.
                for (const listeners of job.listeners.values())
                    for (const listener of listeners) if (!listener.pendingBoundary) listener.after = data.cursor.sequence;
            }
            job.cursor = data.cursor;
            job.initial = false;
            job.connection = 'connected';
            for (const listeners of job.listeners.values())
                for (const listener of listeners) if (listener.pendingBoundary) this.armListener(job, listener);
            this.notify(job);
            this.clearReconnectDeadline();
        })()
            .catch(async (cause) => {
                if (job.operation !== operation || this.jobs.get(job.id) !== job) return;
                if (codeOf(cause) === 'DISCONNECTED' && job.connection === 'reconnecting') return;
                if (codeOf(cause) === 'JOB_TERMINAL' && this.port) {
                    try {
                        const terminal = await this.requestOn(this.port, 'watch', { jobId: job.id }, true);
                        if (job.operation === operation && this.isTerminal(terminal.state)) this.finish(job, terminal);
                        else if (job.operation === operation) this.failRecovery(job, cause);
                    } catch (terminalError) {
                        if (job.operation === operation) this.failRecovery(job, terminalError, true);
                    }
                    return;
                }
                this.failRecovery(job, cause);
                throw cause;
            })
            .finally(() => {
                if (job.recovery === recovery) job.recovery = undefined;
            });
        job.recovery = recovery;
        return recovery;
    }
    private armListener(job: LocalJob, listener: TaskListener): void {
        const port = this.port;
        if (!port) return;
        const wasUnsubscribed = !job.subscriptionId;
        const subscriptionId = (job.subscriptionId ??= crypto.randomUUID());
        const operation = job.operation;
        void this.requestOn(port, 'task-subscribe', { jobId: job.id, subscriptionId }, true)
            .then((data) => {
                if (this.port !== port || job.operation !== operation || job.subscriptionId !== subscriptionId) return;
                listener.after = data.afterSequence;
                listener.pendingBoundary = false;
                if (wasUnsubscribed) job.cursor = data.cursor;
            })
            .catch((cause) => {
                if (this.port === port && job.operation === operation) this.failRecovery(job, cause);
            });
    }
    private makeJob(data: JobData): RemoteJob {
        const existing = this.jobs.get(data.jobId);
        if (existing) return existing.handle;
        const { promise: result, resolve, reject } = Promise.withResolvers<unknown>();
        void result.catch(() => {});
        const job: LocalJob = {
            id: data.jobId,
            state: data.state,
            connection: 'connected',
            listeners: new Map(),
            snapshots: new Set(),
            resolve,
            reject,
            handle: undefined!,
            initial: true,
            operation: 0,
            slowRecoveries: 0,
        };
        const assertLive = () => {
            if (this.isTerminal(job.state)) throw error('JOB_TERMINAL');
            if (this.jobs.get(job.id) !== job) throw job.recoveryError ?? error('DISCONNECTED');
        };
        const handle: RemoteJob = {
            get id() {
                return job.id as RemoteJob['id'];
            },
            get state() {
                return job.state;
            },
            result,
            get connection() {
                return job.connection;
            },
            get recoveryError() {
                return job.recoveryError;
            },
            get cursor() {
                return job.cursor;
            },
            snapshots: (listener) => {
                assertLive();
                const wrapped = (value: unknown, cursor: TaskCursor) => listener(value, cursor);
                job.snapshots.add(wrapped);
                return () => {
                    job.snapshots.delete(wrapped);
                };
            },
            recover: () => {
                assertLive();
                job.slowRecoveries = 0;
                return this.resume(job, true);
            },
            events: new Proxy(
                {},
                {
                    get: (_target, event: string) => (apply: Listener) => {
                        assertLive();
                        const channel = `${decodeURIComponent(job.id.split('/')[1])}:${event}:events`;
                        let listeners = job.listeners.get(channel);
                        if (!listeners) {
                            listeners = new Set();
                            job.listeners.set(channel, listeners);
                        }
                        const listener: TaskListener = { apply, after: job.initial ? 0 : Infinity, pendingBoundary: !job.initial };
                        listeners.add(listener);
                        if (job.initial) {
                            if (!job.recovery && job.connection !== 'recovering') void this.resume(job, false).catch(() => {});
                        } else if (job.connection === 'connected') this.armListener(job, listener);
                        // Newly added listeners during loss/recovery get their own live fence after
                        // recovery completes. Only the pre-existing listeners replay the saved suffix.
                        let removed = false;
                        return () => {
                            if (removed) return;
                            removed = true;
                            listeners!.delete(listener);
                            if (!listeners!.size) job.listeners.delete(channel);
                            if (!job.listeners.size && this.jobs.get(job.id) === job) {
                                job.operation++;
                                job.recovery = undefined;
                                this.unsubscribeWire(job);
                                if (this.port && job.connection === 'recovering') {
                                    job.connection = 'connected';
                                    this.notify(job);
                                }
                                this.clearReconnectDeadline();
                            }
                        };
                    },
                },
            ) as RemoteJob['events'],
            abort: async () => {
                assertLive();
                const port = this.port;
                if (!port) throw error('DISCONNECTED');
                await this.requestOn(port, 'abort', { jobId: job.id });
            },
        };
        job.handle = handle;
        this.jobs.set(job.id, job);
        stateListeners.set(handle, new Set());
        if (this.isTerminal(data.state)) this.finish(job, data);
        return handle;
    }
    private isTerminal(state: JobState) {
        return state === 'succeeded' || state === 'failed' || state === 'cancelled';
    }
    connectionFailed(): void {
        if (this.port) {
            this.disconnect();
            return;
        }
        this.connectionRequested = false;
        for (const waiter of this.waiters) waiter.reject(error('DISCONNECTED'));
        this.waiters.clear();
        for (const job of [...this.jobs.values()])
            if (job.connection === 'reconnecting') this.failRecovery(job, error('DISCONNECTED'), true);
        this.scheduleObserverReconnect();
    }
    disconnect(): void {
        this.loseConnection(true);
    }
    /** Final renderer disposal is separate from a recoverable connection loss. */
    dispose(): void {
        this.disposed = true;
        this.loseConnection(false);
        for (const waiter of this.waiters) waiter.reject(error('DISCONNECTED'));
        this.waiters.clear();
        this.connectionRequested = false;
        for (const job of [...this.jobs.values()]) this.failRecovery(job, error('DISCONNECTED'), true);
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = undefined;
        clearTimeout(this.observerReconnectTimer);
        this.observerReconnectTimer = undefined;
        this.connectionListeners.clear();
        this.listeners.clear();
    }
    private notifyConnection(connected: boolean): void {
        for (const listener of [...this.connectionListeners]) {
            try {
                listener(connected);
            } catch (cause) {
                console.error('[thread:connection]', cause);
            }
        }
    }
    private scheduleObserverReconnect(): void {
        if (
            !this.hasConnected ||
            !this.connectionListeners.size ||
            this.port ||
            this.observerReconnectTimer ||
            this.observerReconnectAttempts >= 4
        )
            return;
        this.observerReconnectTimer = setTimeout(() => {
            this.observerReconnectTimer = undefined;
            if (!this.port && this.connectionListeners.size) {
                this.observerReconnectAttempts++;
                this.connectionRequested = false;
                this.ensureConnected();
            }
        }, 100);
    }
    private loseConnection(reconnect: boolean): void {
        if (!this.port) return;
        const port = this.port;
        this.port = undefined;
        port.close();
        this.connectionRequested = false;
        for (const pending of this.pending.values()) {
            clearTimeout(pending.timer);
            pending.reject(error('DISCONNECTED'));
        }
        this.pending.clear();
        for (const waiter of this.waiters) waiter.reject(error('DISCONNECTED'));
        this.waiters.clear();
        for (const job of this.jobs.values()) {
            job.operation++;
            job.recovery = undefined;
            job.subscriptionId = undefined;
            job.connection = 'reconnecting';
            job.slowRecoveries = 0;
            this.notify(job);
        }
        this.notifyConnection(false);
        if (this.jobs.size && reconnect) {
            this.reconnectTimer ??= setTimeout(() => {
                this.reconnectTimer = undefined;
                for (const job of [...this.jobs.values()])
                    if (job.connection === 'reconnecting' || job.connection === 'recovering')
                        this.failRecovery(job, error('PORT_NOT_READY'), true);
                this.connectionRequested = false;
            }, this.readyTimeoutMs);
            this.ensureConnected();
        } else if (reconnect) this.scheduleObserverReconnect();
    }
    private ready(): Promise<MessagePort> {
        if (this.port) return Promise.resolve(this.port);
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.waiters.delete(waiter);
                if (!this.waiters.size) this.connectionRequested = false;
                reject(error('PORT_NOT_READY'));
            }, this.readyTimeoutMs);
            const waiter = {
                resolve: (port: MessagePort) => {
                    clearTimeout(timer);
                    resolve(port);
                },
                reject: (cause: unknown) => {
                    clearTimeout(timer);
                    reject(cause);
                },
            };
            this.waiters.add(waiter);
            this.ensureConnected();
        });
    }
    private requestOn(port: MessagePort, kind: string, fields: Record<string, unknown>, bounded = false): Promise<any> {
        if (port !== this.port) return Promise.reject(error('DISCONNECTED'));
        const id = ++this.sequence;
        return new Promise((resolve, reject) => {
            const timer = bounded
                ? setTimeout(() => {
                      this.pending.delete(id);
                      reject(error('JOB_RECOVERY_TIMEOUT'));
                  }, this.readyTimeoutMs)
                : undefined;
            this.pending.set(id, { resolve, reject, timer });
            try {
                port.postMessage({ kind, id, ...fields });
            } catch (cause) {
                clearTimeout(timer);
                this.pending.delete(id);
                reject(cause);
            }
        });
    }
    private async request(kind: string, fields: Record<string, unknown>, bounded = false): Promise<any> {
        return this.requestOn(await this.ready(), kind, fields, bounded);
    }
    call(group: string, method: string, args: unknown[]): Promise<unknown> {
        return this.request('call', { group, method, args });
    }
    async watch(jobId: string): Promise<RemoteJob> {
        const existing = this.jobs.get(jobId);
        if (existing) return existing.handle;
        return this.makeJob(await this.request('watch', { jobId }, true));
    }
    subscribe(channel: string, listener: Listener): () => void {
        this.ensureConnected();
        let set = this.listeners.get(channel);
        if (!set) {
            set = new Set();
            this.listeners.set(channel, set);
            this.port?.postMessage({ kind: 'subscribe', channel });
        }
        const wrapped = (payload: unknown) => listener(payload);
        set.add(wrapped);
        return () => {
            set.delete(wrapped);
            if (!set.size && this.listeners.get(channel) === set) {
                this.listeners.delete(channel);
                this.port?.postMessage({ kind: 'unsubscribe', channel });
            }
        };
    }
}
