import type { JobState, RemoteJob } from '~/electron/thread/contract.ts';

type Listener = (payload: unknown) => void;
type TaskListener = (payload: unknown, sequence: number) => void;
const stateListeners = new WeakMap<RemoteJob, Set<() => void>>();
/** Local state notifications for React views; never creates another wire subscription. */
export function observeJobState(job: RemoteJob, listener: () => void): () => void {
    const listeners = stateListeners.get(job);
    if (!listeners) return () => {};
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
function clearStateListeners(job: RemoteJob): void {
    stateListeners.get(job)?.clear();
    stateListeners.delete(job);
}
const error = (code: string, message = code) => Object.assign(new Error(message), { code });
interface LocalJob {
    id: string;
    state: JobState;
    error?: Error;
    listeners: Map<string, Set<TaskListener>>;
    resolve(value: unknown): void;
    reject(reason: unknown): void;
    result: Promise<unknown>;
    handle: RemoteJob;
}

/** One renderer-to-module connection. Request ids and job ids never share a namespace. */
export class DirectClient {
    private port?: MessagePort;
    private connectionRequested = false;
    private sequence = 0;
    private pending = new Map<number, { resolve(value: any): void; reject(reason: unknown): void }>();
    private listeners = new Map<string, Set<Listener>>();
    private jobs = new Map<string, LocalJob>();
    private waiters = new Set<{ resolve(port: MessagePort): void; reject(reason: unknown): void }>();
    constructor(private readyTimeoutMs = 10_000, private reconnect: () => void = () => {}) {}

    ensureConnected(): void {
        if (this.port || this.connectionRequested) return;
        this.connectionRequested = true;
        this.reconnect();
    }
    connect(port: MessagePort): void {
        if (this.port) this.disconnect();
        this.connectionRequested = false;
        this.port = port;
        port.onmessage = ({ data }) => {
            if (this.port !== port) return;
            if (data?.kind === 'event') {
                for (const listener of [...(this.listeners.get(data.channel) ?? [])]) {
                    try { listener(data.payload); } catch (e) { console.error('[thread:event]', e); }
                }
            } else if (data?.kind === 'task-event') {
                const job = this.jobs.get(data.jobId);
                for (const listener of [...(job?.listeners.get(data.channel) ?? [])]) {
                    try { listener(data.payload, data.sequence); } catch (e) { console.error('[thread:task-event]', e); }
                }
                // Acknowledges transport consumption, not React rendering.
                port.postMessage({ kind: 'ack', jobId: data.jobId, sequence: data.sequence });
            } else if (data?.kind === 'task-state') {
                const job = this.jobs.get(data.jobId);
                if (job && job.state !== data.state) {
                    job.state = data.state;
                    for (const listener of [...(stateListeners.get(job.handle) ?? [])]) {
                        try { listener(); } catch (cause) { console.error('[thread:task-state]', cause); }
                    }
                }
            } else if (data?.kind === 'task-end') {
                const job = this.jobs.get(data.jobId);
                if (!job) return;
                job.state = data.state;
                if (data.error) job.reject(error(data.error.code, data.error.message));
                else job.resolve(data.value);
                job.listeners.clear();
                clearStateListeners(job.handle);
                this.jobs.delete(data.jobId);
            } else if (data?.kind === 'result' || data?.kind === 'task-accepted') {
                const pending = this.pending.get(data.id);
                if (!pending) return;
                this.pending.delete(data.id);
                if (data.error) pending.reject(error(data.error.code, data.error.message));
                else pending.resolve(data.kind === 'task-accepted' ? this.makeJob(data) : data.value);
            }
        };
        const lost = () => { if (this.port === port) this.disconnect(); };
        port.onmessageerror = lost;
        port.addEventListener('close', lost);
        port.start();
        for (const channel of this.listeners.keys()) port.postMessage({ kind: 'subscribe', channel });
        for (const waiter of this.waiters) waiter.resolve(port);
        this.waiters.clear();
    }

    private makeJob(data: { jobId: string; state: JobState; value?: unknown; error?: { code: string; message: string }; resultUnavailable?: boolean }): RemoteJob {
        const existing = this.jobs.get(data.jobId);
        if (existing) return existing.handle;
        let resolve!: (value: unknown) => void;
        let reject!: (reason: unknown) => void;
        const result = new Promise<unknown>((yes, no) => { resolve = yes; reject = no; });
        // A rejected task is not an unhandled global error before a caller awaits job.result.
        void result.catch(() => {});
        const job: LocalJob = { id: data.jobId, state: data.state, listeners: new Map(), resolve, result, handle: undefined!,
            reject: cause => { job.error = cause instanceof Error ? cause : new Error(String(cause)); reject(job.error); } };
        const assertLive = () => {
            if (this.isTerminal(job.state)) throw error('JOB_TERMINAL');
            if (job.error) throw job.error;
            if (this.jobs.get(job.id) !== job) throw error('DISCONNECTED');
        };
        const handle: RemoteJob = {
            get id() { return data.jobId as RemoteJob['id']; },
            get state() { return job.state; },
            get result() { return job.result; },
            events: new Proxy({}, { get: (_target, event: string) => (listener: Listener) => {
                assertLive();
                const channel = `${this.groupOf(data.jobId)}:${event}:events`;
                let listeners = job.listeners.get(channel);
                if (!listeners) { listeners = new Set(); job.listeners.set(channel, listeners); }
                // Each listener gets an enqueue fence, even when the connection is already subscribed.
                // FIFO replies arm it before new events; older transport/reserved/waiting data is ignored.
                let afterSequence = Infinity;
                void this.request('task-subscribe', { jobId: job.id }).then(data => {
                    afterSequence = data.afterSequence;
                }).catch(cause => {
                    if (this.jobs.get(job.id) !== job) return;
                    job.reject(cause);
                    job.listeners.clear();
                    clearStateListeners(job.handle);
                    this.jobs.delete(job.id);
                });
                const wrapped: TaskListener = (payload, sequence) => { if (sequence > afterSequence) listener(payload); };
                listeners.add(wrapped);
                let removed = false;
                return () => {
                    if (removed) return;
                    removed = true;
                    listeners!.delete(wrapped);
                    if (!listeners!.size) {
                        job.listeners.delete(channel);
                        if (!job.listeners.size && this.jobs.get(job.id) === job)
                            void this.request('task-unsubscribe', { jobId: job.id }).catch(() => {});
                    }
                };
            } }) as RemoteJob['events'],
            abort: async () => { assertLive(); await this.request('abort', { jobId: job.id }); },
        };
        job.handle = handle;
        if (this.isTerminal(data.state)) {
            if (data.resultUnavailable) reject(error('JOB_RESULT_NOT_CACHED'));
            else if (data.error) reject(error(data.error.code, data.error.message));
            else resolve(data.value);
        } else {
            this.jobs.set(data.jobId, job);
            stateListeners.set(handle, new Set());
            // Wait until the caller's await continuation can attach an immediate listener.
            setTimeout(() => { if (this.jobs.get(job.id) === job) this.port?.postMessage({ kind: 'activate', jobId: job.id }); }, 0);
        }
        return handle;
    }
    private isTerminal(state: JobState) { return state === 'succeeded' || state === 'failed' || state === 'cancelled'; }
    private groupOf(id: string) { return decodeURIComponent(id.split('/')[1] ?? ''); }
    connectionFailed(): void {
        if (this.port) this.disconnect();
        this.connectionRequested = false;
        for (const waiter of this.waiters) waiter.reject(error('DISCONNECTED'));
        this.waiters.clear();
    }
    disconnect(): void {
        if (!this.port) return;
        this.port.close(); this.port = undefined;
        this.connectionRequested = false;
        for (const pending of this.pending.values()) pending.reject(error('DISCONNECTED'));
        this.pending.clear();
        for (const job of this.jobs.values()) {
            job.reject(error('DISCONNECTED')); job.listeners.clear(); clearStateListeners(job.handle);
        }
        this.jobs.clear();
        for (const waiter of this.waiters) waiter.reject(error('DISCONNECTED'));
        this.waiters.clear();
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
                resolve: (port: MessagePort) => { clearTimeout(timer); resolve(port); },
                reject: (reason: unknown) => { clearTimeout(timer); reject(reason); },
            };
            this.waiters.add(waiter);
            this.ensureConnected();
        });
    }
    private async request(kind: string, fields: Record<string, unknown>): Promise<any> {
        const port = await this.ready();
        if (port !== this.port) throw error('DISCONNECTED');
        const id = ++this.sequence;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            try { port.postMessage({ kind, id, ...fields }); }
            catch (e) { this.pending.delete(id); reject(e); }
        });
    }
    call(group: string, method: string, args: unknown[]): Promise<unknown> { return this.request('call', { group, method, args }); }
    async watch(jobId: string): Promise<RemoteJob> {
        const data = await this.request('watch', { jobId });
        return this.makeJob(data);
    }
    subscribe(channel: string, listener: Listener): () => void {
        this.ensureConnected();
        let set = this.listeners.get(channel);
        if (!set) { set = new Set(); this.listeners.set(channel, set); this.port?.postMessage({ kind: 'subscribe', channel }); }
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
