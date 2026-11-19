import { BatchedValue, type FrameScheduler, nextFrame } from './batched-value.ts';
import type { StreamItem } from './types.ts';

/**
 * 一个任务的全部业务累积。
 *
 * 只暴露两样东西：收到了多少条（状态行用），以及全量文本（打字机渲染和复制用）。
 *
 * 快照是**字符串**，天然不可变，所以不需要给 React 造冻结副本；也不按块切分 ——
 * 页面是一条连续文本，不按条目建元素，分块订阅在这里没有任何收益。
 */
export class AutomationData {
    private items: StreamItem[] = [];

    /** 已收到条数。 */
    readonly count: BatchedValue<number>;
    /** 全量文本（每条后面留一个空格）；一次通知最多拼一次。 */
    readonly text: BatchedValue<string>;

    constructor(frame: FrameScheduler = nextFrame) {
        this.count = new BatchedValue(() => this.items.length, frame);
        this.text = new BatchedValue(() => this.items.map((item) => `${item.text} `).join(''), frame);
    }

    /**
     * 追加一条流数据。
     *
     * 序号必须严格衔接：这里和传输层（direct-client 的 cursor）各做了一次连续性检查，
     * 任何一层发现断档都直接抛错，不会静默把缺的数据补成别的样子。
     */
    append(item: StreamItem): void {
        if (item.index !== this.items.length) throw new Error('AUTOMATION_GAP');
        this.items.push(item);
        this.count.mark();
        this.text.mark();
    }

    /** 立刻把待发通知发出去（任务终态时用，不必再多等一帧）。 */
    flushPendingNotifications(): void {
        this.count.flush();
        this.text.flush();
    }
}
