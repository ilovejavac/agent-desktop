/**
 * 一个可以直接喂给 `useSyncExternalStore` 的值。
 *
 * 流式数据一秒可能来几百条，不能每条都通知 React —— 这里就负责把"变了好多次"
 * 压缩成"这一帧变了"，同时保证**任何时刻读到的都是最新值**。
 *
 * 四条语义（实现里逐条对应）：
 *   1. 脏读不消耗通知：getSnapshot 发现脏了立刻重算，所以通知还没发出去时读到的也是新值。
 *   2. 按帧合批：普通变化用 requestAnimationFrame，一帧最多通知一次订阅者。
 *   3. 紧急变更插队：`mark(true)`（槽位、任务状态）用微任务，不等下一帧。
 *   4. 没人订阅时不排程：只置脏，等真的有人来读时再算。
 */

/** 排帧函数；测试里会注入一个手动触发的实现，浏览器/SSR 下退化成微任务。 */
export type FrameScheduler = (notify: () => void) => void;

export const nextFrame: FrameScheduler = (notify) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(notify);
    else queueMicrotask(notify);
};

export class BatchedValue<T> {
    private listeners = new Set<() => void>();
    /** 数据比缓存新。 */
    private dirty = true;
    /** 本轮已经排过一次通知。 */
    private scheduled = false;
    /** 排程次数；用来让"紧急变更"抢掉本轮已经排好的帧回调。 */
    private generation = 0;
    private cached!: T;

    constructor(
        private read: () => T,
        private frame: FrameScheduler = nextFrame,
    ) {}

    /**
     * 读到的一定是最新值：脏了就现算，算完清脏。
     *
     * 这份缓存是必须的：数据没变时**引用必须稳定**，否则 `useSyncExternalStore`
     * 会把"每次读都是个新对象"当成变化，转到死循环。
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

    /** 数据变了。`urgent` = 需要尽快让 React 看到（微任务），不等下一帧。 */
    mark(urgent = false): void {
        this.dirty = true;
        if (!this.listeners.size) return; // 没人订阅：不排程，等下次 getSnapshot 现算
        if (this.scheduled && !urgent) return; // 本帧已经排过，合并掉
        this.scheduled = true;
        const generation = ++this.generation;
        const notify = (): void => {
            if (generation === this.generation) this.flush();
        };
        (urgent ? queueMicrotask : this.frame)(notify);
    }

    /**
     * 立刻把待发的通知发出去。任务结束时用它，避免终态还要多等一帧。
     *
     * 不去判断"值到底变没变"：快照没变时 React 自己用 Object.is 比过就不会重渲染，
     * 多一个标志位只会多一处要维护的状态。
     */
    flush(): void {
        this.generation++; // 已排好的帧回调作废，同一批通知不会发两次
        this.scheduled = false;
        if (!this.listeners.size) return;
        this.getSnapshot(); // 先让缓存变新，再叫订阅者来读
        // 复制一份再遍历：订阅者在通知里退订是合法操作。
        for (const listener of [...this.listeners]) listener();
    }
}
