type Listener = (payload: unknown) => void;
const error = (code: string, message = code) => Object.assign(new Error(message), { code });

/** No invoke fallback. Only connection acquisition is timed; started calls have no timeout. */
export class DirectClient {
    private port?: MessagePort;
    private sequence = 0;
    private pending = new Map<number, { resolve(value: unknown): void; reject(reason: unknown): void }>();
    private listeners = new Map<string, Set<Listener>>();
    private waiters = new Set<{ resolve(port: MessagePort): void; reject(reason: unknown): void }>();
    constructor(private readyTimeoutMs = 10_000, private reconnect: () => void = () => {}) {}

    connect(port: MessagePort): void {
        if (this.port) this.disconnect();
        this.port = port;
        port.onmessage = ({ data }) => {
            if (this.port !== port) return;
            if (data?.kind === 'event') {
                for (const listener of [...(this.listeners.get(data.channel) ?? [])]) {
                    try { listener(data.payload); } catch (e) { console.error('[thread:event]', e); }
                }
            } else if (data?.kind === 'result') {
                const pending = this.pending.get(data.id);
                if (!pending) return;
                this.pending.delete(data.id);
                if (data.error) pending.reject(error(data.error.code, data.error.message));
                else pending.resolve(data.value);
            }
        };
        const lost = () => {
            if (this.port !== port) return;
            this.disconnect();
            this.reconnect();
        };
        port.onmessageerror = lost;
        port.addEventListener('close', lost);
        port.start();
        for (const channel of this.listeners.keys()) port.postMessage({ kind: 'subscribe', channel });
        for (const waiter of this.waiters) waiter.resolve(port);
        this.waiters.clear();
    }

    disconnect(): void {
        // Port-close and main's utility-exit notification can report the same loss.
        // Calls awaiting the next connection must survive the duplicate notification.
        if (!this.port) return;
        this.port.close();
        this.port = undefined;
        for (const pending of this.pending.values()) pending.reject(error('DISCONNECTED'));
        this.pending.clear();
        for (const waiter of this.waiters) waiter.reject(error('DISCONNECTED'));
        this.waiters.clear();
    }

    private ready(): Promise<MessagePort> {
        if (this.port) return Promise.resolve(this.port);
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.waiters.delete(waiter);
                reject(error('PORT_NOT_READY'));
            }, this.readyTimeoutMs);
            const waiter = {
                resolve: (port: MessagePort) => { clearTimeout(timer); resolve(port); },
                reject: (reason: unknown) => { clearTimeout(timer); reject(reason); },
            };
            this.waiters.add(waiter);
        });
    }

    async call(group: string, method: string, args: unknown[]): Promise<unknown> {
        const port = await this.ready();
        if (port !== this.port) throw error('DISCONNECTED');
        const id = ++this.sequence;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            try { port.postMessage({ kind: 'call', id, group, method, args }); }
            catch (e) { this.pending.delete(id); reject(e); }
        });
    }

    subscribe(channel: string, listener: Listener): () => void {
        let set = this.listeners.get(channel);
        if (!set) {
            set = new Set(); this.listeners.set(channel, set);
            this.port?.postMessage({ kind: 'subscribe', channel });
        }
        // Each registration is independent, even when the callback identity is shared.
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
