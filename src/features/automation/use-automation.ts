import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { BatchedValue } from './model/batched-value.ts';
import type { AutomationSlot, SlotView } from './model/types.ts';
import { automationSession } from './model/session.ts';

/** 打字机每帧至少露出的字数（约 180 字/秒，看得出是在打字）。 */
const TYPING_CHARS_PER_FRAME = 3;
/** 落后的上限：超过就先追上再继续打字，显示滞后有界。 */
const MAX_BACKLOG = 240;

/** 只观察本地槽位；组件卸载不解除后台事件订阅。 */
export function useAutomationSlot(slot: AutomationSlot): SlotView {
    return useAutomationSource(automationSession.slot(slot));
}

/** 订阅任意一个数据源：任务状态、条数、全量文本。 */
export function useAutomationSource<T>(source: BatchedValue<T>): T {
    return useSyncExternalStore(source.subscribe, source.getSnapshot);
}

/**
 * 打字机：已经收到的文本逐帧往外露，而不是一下子铺满。
 *
 * 两条规则：
 *   - 每帧至少露出 `TYPING_CHARS_PER_FRAME` 个字 —— 这就是看得见的"打字"；
 *   - 落后超过 `MAX_BACKLOG` 个字就一次追上 —— 后台比打字快时（极速档 500 条/秒）
 *     显示只滞后这么一点，不会被越甩越远，也不会把已经收到的内容丢掉。
 *
 * 重新挂载时从 0 开始按同一套规则追，第一帧就会贴到滞后上限附近，
 * 所以看到的是"接着流"，而不是把历史重新打一遍。
 */
export function useTypedText(source: BatchedValue<string>): string {
    const available = useAutomationSource(source);
    const [shown, setShown] = useState(0);
    const latest = useRef(available);
    latest.current = available;

    useEffect(() => {
        let frame = requestAnimationFrame(function step() {
            setShown((current) => {
                const target = latest.current.length;
                if (current >= target) return current; // 追平了：状态不变，React 不会重渲染
                return Math.min(target, Math.max(current + TYPING_CHARS_PER_FRAME, target - MAX_BACKLOG));
            });
            frame = requestAnimationFrame(step);
        });
        return () => cancelAnimationFrame(frame);
    }, []);

    return available.slice(0, shown);
}
