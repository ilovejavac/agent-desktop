import { memo } from 'react';
import { automationSession } from '../model/session.ts';
import { useAutomationSource } from '../use-automation.ts';

/**
 * 任务的结果列表。
 *
 * 订阅分成两级：这里只订阅"有哪些块"，每个块再各自订阅自己那 64 条。
 * 于是第 1000 条到达时只有当前块重渲染，而不是整页 1000 行。
 *
 * `memo` 能真的挡住重渲染，是因为块快照是**冻结**的：同一块没变化时
 * getSnapshot 返回的永远是同一个数组引用。
 */
export function AutomationJobResults({ id }: { id: string }) {
    const blockIds = useAutomationSource(automationSession.entry(id).data.blockIds);

    return (
        <ul
            className="rounded-md border border-border bg-muted/30 p-3 font-mono text-xs leading-6 break-words"
            data-results={id}
        >
            {blockIds.length === 0
                ? <li>等待任务内容。</li>
                : blockIds.map(index => <ItemBlock key={index} id={id} index={index} />)}
        </ul>
    );
}

/** 一个块：订阅自己那份快照，块之间互不影响。 */
const ItemBlock = memo(function ItemBlock({ id, index }: { id: string; index: number }) {
    const items = useAutomationSource(automationSession.entry(id).data.block(index));
    return <>{items.map(item => <li key={item.index}>#{String(item.index).padStart(3, '0')} {item.text}</li>)}</>;
});
