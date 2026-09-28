import { setTimeout as delay } from 'node:timers/promises';
import { emit, task } from '~/electron/service.ts';
import type { AutomationResult, AutomationSnapshot, StreamItem } from './automation.events.ts';

export default {
    /** 普通 task：只发送事件，Worker 不累计历史。Renderer 可以自己持续存进 store。 */
    produce: task(async (signal, text: string, count: number): Promise<number> => {
        const result = await emitItems(signal, text, count, 30);
        return result.total;
    }),

    /** 页面默认使用普通 task，全部累计由 Renderer 的模块级 store 完成。 */
    stream: task((signal, text: string, count: number, intervalMs: number = 2) =>
        emitItems(signal, text, count, intervalMs)),

    /** 保留的可恢复示例：在相同收发流程上，显式增加业务累计和快照读取。 */
    simulate: task.withSnapshot<AutomationSnapshot>()(
        async (signal, snapshots, text: string, count: number, intervalMs: number = 2): Promise<AutomationResult> => {
            // 这份数组由业务创建；框架不会根据 emit 自动保存全部历史。
            const items: StreamItem[] = [];
            snapshots.provide(() => snapshots.capture({ items, elapsedMs: null }));

            return await emitItems(signal, text, count, intervalMs, item => {
                items.push(item); // 先更新权威状态，再发对应事件，保证快照与增量一致。
            });
        },
    ),
};

/** 两种任务共用的模拟循环；beforeEmit 只用于可恢复版本的业务累计。 */
async function emitItems(
    signal: AbortSignal,
    text: string,
    count: number,
    intervalMs: number,
    beforeEmit?: (item: StreamItem) => void,
): Promise<AutomationResult> {
    const total = Number.isFinite(count) ? Math.max(0, Math.min(5000, Math.floor(count))) : 0;
    const interval = Number.isFinite(intervalMs) ? Math.max(0, Math.min(100, intervalMs)) : 2;
    const startedAt = performance.now();

    for (let index = 0; index < total; index++) {
        if (index > 0) await delay(interval, undefined, { signal });
        const item = { index, text: `${text} · ${index}` };
        beforeEmit?.(item);
        // 只等待 Utility 接收并纳入最近64条窗口；不等 Renderer ACK 或 React 绘制。
        await emit.automation.item(item);
    }

    const elapsedMs = Math.round(performance.now() - startedAt);
    await emit.automation.done({ total, elapsedMs });
    // job.result 是最终结果；不把历史数组塞进终态缓存。
    return { text, total, elapsedMs };
}
