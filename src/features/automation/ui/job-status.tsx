import { automationSession } from '../model/session.ts';
import { useAutomationSource } from '../use-automation.ts';

/**
 * 任务状态行。
 *
 * 数据来自 job 的**状态通知**，和流内容分开订阅：
 * 条数在涨只重渲染条数那个 span，不会带着状态行一起重渲染。
 */
export function AutomationJobStatus({ id }: { id: string }) {
    const status = useAutomationSource(automationSession.entry(id).status);
    const lost = status.connection === 'failed';

    return (
        <div className="space-y-2 text-xs text-muted-foreground" data-job-status={id}>
            <div>
                状态：{status.state} · 连接：{status.connection} · <ReceivedCount id={id} />
                {status.dispatchMs === null ? '' : ` · 提交 ${status.dispatchMs}ms`}
                {status.elapsedMs === null ? '' : ` · 后台 ${status.elapsedMs}ms`}
            </div>
            <p>普通 task · 事件持续写入本地 store · 切换视图不重新订阅</p>
            {status.error && (
                <div className="rounded-md border border-destructive/40 p-3 text-destructive">
                    {status.error}
                    {lost && <span> · 连接或订阅恢复失败；可停止仍在运行的任务后手动重新开始。</span>}
                </div>
            )}
        </div>
    );
}

/** 已收到条数：单独订阅，所以高频更新只影响这一个数字。 */
function ReceivedCount({ id }: { id: string }) {
    const count = useAutomationSource(automationSession.entry(id).data.count);
    return <span data-item-count={count}>本地累计 {count} 条</span>;
}
