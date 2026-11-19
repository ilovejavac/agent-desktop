/** One module's control plane. Failed startups never retry themselves. */
export class ModuleProcess<T> {
    private child?: T;
    private pending?: Promise<T>;
    private ready = false;
    private stopping = false;
    private mayRestart = false;
    private cancelStart?: () => void;
    get current(): T | undefined {
        return this.ready && !this.stopping ? this.child : undefined;
    }
    constructor(
        private fork: (ready: () => void, exit: () => void) => T,
        private lost: () => void,
        private terminate: (child: T) => void,
        private timeoutMs = 10_000,
    ) {}

    start(recovery = false): Promise<T> {
        if (this.stopping) return Promise.reject(new Error('SHUTDOWN'));
        if (!recovery) this.mayRestart = true; // actual use, not a ready/exit loop, re-arms recovery
        if (this.ready && this.child) return Promise.resolve(this.child);
        if (this.pending) return this.pending;
        const { promise, resolve, reject } = Promise.withResolvers<T>();
        this.pending = promise;
        let child: T;
        const timer = setTimeout(() => {
            if (this.child !== child || this.ready) return;
            this.child = undefined;
            this.pending = undefined;
            this.cancelStart = undefined;
            reject(new Error('MODULE_START_TIMEOUT'));
            this.terminate(child);
        }, this.timeoutMs);
        this.cancelStart = () => {
            clearTimeout(timer);
            this.pending = undefined;
            reject(new Error('SHUTDOWN'));
        };
        try {
            child = this.fork(
                () => {
                    if (this.child !== child || this.stopping) return;
                    clearTimeout(timer);
                    this.ready = true;
                    this.pending = undefined;
                    this.cancelStart = undefined;
                    resolve(child);
                },
                () => {
                    if (this.child !== child) return;
                    clearTimeout(timer);
                    const restart = this.ready && this.mayRestart && !this.stopping;
                    this.mayRestart = false;
                    this.child = undefined;
                    this.ready = false;
                    this.pending = undefined;
                    this.cancelStart = undefined;
                    reject(new Error('MODULE_EXIT'));
                    this.lost();
                    if (restart) void this.start(true).catch(() => {});
                },
            );
            this.child = child;
        } catch (error) {
            clearTimeout(timer);
            this.pending = undefined;
            this.cancelStart = undefined;
            reject(error instanceof Error ? error : new Error(String(error)));
        }
        return promise;
    }
    stop(): T | undefined {
        this.stopping = true;
        this.cancelStart?.();
        this.cancelStart = undefined;
        return this.child;
    }
}
