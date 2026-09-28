import { useState, useSyncExternalStore } from 'react';
import type { DataSource } from './model/batched-value.ts';
import type { AutomationSlot, SlotView } from './model/types.ts';
import { automationSession } from './model/session.ts';

/** 只观察本地槽位；组件卸载不解除后台事件订阅。 */
export function useAutomationSlot(slot: AutomationSlot): SlotView {
    return useAutomationSource(automationSession.slot(slot));
}

/** 订阅任意一个数据源：任务状态、条数、某个块的条目。 */
export function useAutomationSource<T>(source: DataSource<T>): T {
    const [ ] = useState('')
    return useSyncExternalStore(source.subscribe, source.getSnapshot);
}
