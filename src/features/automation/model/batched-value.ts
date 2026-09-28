/**
 * 一个可以直接喂给 `useSyncExternalStore` 的值。
 *
 * 流式数据一秒可能来几百条，不能每条都通知 React —— 这里就负责把"变了好多次"
 * 压缩成"这一帧变了"，同时保证**任何时刻读到的都是最新值**。
 *
 * 四条语义（实现里逐条对应）：
 *   1. 脏读不消耗通知：getSnapshot 发现脏了立刻重算，所以通知还没发出去时读到的也是新值。
 *   2. 按帧合批：普通变化用 requestAnimationFrame，一帧最多通知一次订阅者。
 *   3. 结构变化插队：列表结构变了（例如多了一个块）用微任务，不等下一帧。
 *   4. 没人订阅时不排程：只置脏，等真的有人来读时再算。
 */

/** 页面上所有可订阅数据（槽位、状态、计数、块内容）都满足这个接口。 */
export interface DataSource<T> {
    subscribe(listener: () => void): () => void;
    getSnapshot(): T;
}

/** 排帧函数；测试里会注入一个手动触发的实现，浏览器/SSR 下退化成微任务。 */
export type FrameScheduler = (notify: () => void) => void;

export const nextFrame: FrameScheduler = notify => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(notify);
    else queueMicrotask(notify);
};

export class BatchedValue<T> implements DataSource<T> {
    private listeners = new Set<() => void>();
    /** 数据比缓存新。 */
    private dirty = true;
    /** 有变化还没通知订阅者。 */
    private pending = false;
    /** 本轮已经排过一次通知。 */
    private scheduled = false;
    /** 排程次数；用来让"结构变化"抢掉本轮已经排好的帧回调。 */
    private generation = 0;
    private cached!: T;

    constructor(private read: () => T, private frame: FrameScheduler = nextFrame) {}

    /**
     * 读到的一定是最新值：脏了就现算，算完清脏。
     * 关键点是**不清 pending** —— 通知该发的还得发，读一次不等于消费掉这次变化。
     */
    getSnapshot = (): T => {
        if (this.dirty) {
            this.cached = this.read();
            this.dirty = false;
        }
        return this.cached;
    };

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    /** 数据变了。`structural` = 列表结构也变了（需要尽快让 React 看到，不等帧）。 */
    mark(structural = false): void {
        this.dirty = true;
        this.pending = true;
        if (!this.listeners.size) return; // 没人订阅：不排程，等下次 getSnapshot 现算
        if (this.scheduled && !structural) return; // 本帧已经排过，合并掉
        this.scheduled = true;
        const generation = ++this.generation;
        const notify = (): void => {
            if (generation === this.generation) this.flush();
        };
        (structural ? queueMicrotask : this.frame)(notify);
    }

    /** 立刻把待发通知发出去。任务结束时用它，避免终态还要多等一帧。 */
    flush(): void {
        this.generation++;
        this.scheduled = false;
        if (!this.pending || !this.listeners.size) return;
        this.pending = false;
        this.getSnapshot(); // 先让缓存变新，再叫订阅者来读
        // 复制一份再遍历：订阅者在通知里退订是合法操作。
        for (const listener of [...this.listeners]) listener();
    }
}
