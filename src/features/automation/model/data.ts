import { BatchedValue, nextFrame, type FrameScheduler } from './batched-value.ts';
import type { AutomationSnapshot, StreamItem } from './types.ts';

/** 每 64 条一个块：页面按块订阅，新到一条只让"当前块"重渲染。 */
const BLOCK_SIZE = 64;

interface Block {
    /** 可变后备数组。只有本模块碰它，React 永远看不到。 */
    items: StreamItem[];
    /** 订阅者读到的冻结副本。 */
    source: BatchedValue<readonly StreamItem[]>;
}

/**
 * 一个任务的全部业务累积。
 *
 * 这里刻意**不**做成不可变列表：1000 条流式数据每次复制整个数组是 O(n²)。
 * 所以分三层，从下往上读：
 *
 *   received        收到了多少条（连续性靠 item.index 严格 +1 断言，不靠框架游标）
 *   blocks          每 64 条一个块，块里是可变数组
 *   block.source    每块一个 BatchedValue：页面只订阅自己那一块
 *
 * 不可变只发生在最上层那一小块快照上，而且有缓存（脏了才重算），
 * 所以 memo 的比较是有效的。
 */
export class AutomationData {
    private received = 0;
    private blocks = new Map<number, Block>();

    /** 已收到条数。 */
    readonly count: BatchedValue<number>;
    /** 现有块的下标列表；跨块时算结构变化，通知会插队到微任务。 */
    readonly blockIds: BatchedValue<readonly number[]>;

    constructor(private frame: FrameScheduler = nextFrame) {
        this.count = new BatchedValue(() => this.received, frame);
        this.blockIds = new BatchedValue(
            () => Object.freeze(Array.from({ length: Math.ceil(this.received / BLOCK_SIZE) }, (_, index) => index)),
            frame,
        );
    }

    /** 第 index 块的订阅源。块不存在就先建一个空的（等有数据再填）。 */
    block(index: number): BatchedValue<readonly StreamItem[]> {
        return this.blockOf(index).source;
    }

    /**
     * 追加一条流数据。
     *
     * 序号必须严格衔接：这里和传输层（direct-client 的 cursor）各做了一次连续性检查，
     * 任何一层发现断档都直接抛错，不会静默把缺的数据补成别的样子。
     */
    append(item: StreamItem): void {
        if (item.index !== this.received) throw new Error('AUTOMATION_GAP');

        const blockIndex = Math.floor(this.received / BLOCK_SIZE);
        const block = this.blockOf(blockIndex);
        // 冻结副本：React 拿到的数组从内容到引用都不会再变，旧快照也永远不被改写。
        block.items.push(Object.freeze({ ...item }));
        this.received++;

        block.source.mark(); // 只有这个块和总数需要重渲染
        this.count.mark();
        if (this.received % BLOCK_SIZE === 1) this.blockIds.mark(true); // 刚开了新块：列表结构变了
    }

    /** 供快照消费者整体替换数据；普通 task 页面只使用 append，不调用这里。 */
    replace(snapshot: AutomationSnapshot): void {
        if (snapshot.items.some((item, index) => item.index !== index)) throw new Error('AUTOMATION_GAP');

        const previous = this.received;
        // 一趟遍历同时覆盖"已有的块"和"快照新引入的块"，每块就地重填，
        // 不发布半成品快照。新块的 BatchedValue 初始就是脏的，读的时候现算。
        const blockCount = Math.max(this.blocks.size, Math.ceil(snapshot.items.length / BLOCK_SIZE));
        for (let index = 0; index < blockCount; index++) {
            const block = this.blockOf(index);
            block.items.splice(0);
            for (const item of snapshot.items.slice(index * BLOCK_SIZE, (index + 1) * BLOCK_SIZE)) {
                block.items.push(Object.freeze({ ...item }));
            }
            block.source.mark(true);
        }

        this.received = snapshot.items.length;
        this.count.mark(true);
        if (previous !== this.received) this.blockIds.mark(true);
    }

    /** 立刻把待发通知发出去（任务终态时用，不必再多等一帧）。 */
    flushPendingNotifications(): void {
        this.count.flush();
        this.blockIds.flush();
        for (const block of this.blocks.values()) block.source.flush();
    }

    private blockOf(index: number): Block {
        let block = this.blocks.get(index);
        if (!block) {
            const items: StreamItem[] = [];
            block = { items, source: new BatchedValue(() => Object.freeze([...items]), this.frame) };
            this.blocks.set(index, block);
        }
        return block;
    }
}
