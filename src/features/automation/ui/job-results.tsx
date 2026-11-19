import { MessageScroller } from '@/shared/ui/agents/message-scroller.tsx';
import { StreamingResponse, type StreamingResponseStatus } from '@/shared/ui/agents/streaming-response.tsx';
import { automationSession } from '../model/session.ts';
import type { AutomationStatus } from '../model/types.ts';
import { useAutomationSource, useTypedText } from '../use-automation.ts';

/**
 * 任务结果：beUI 的响应卡片（和聊天页 ResponseDemo 同一个 `StreamingResponse`），
 * 外面套 beUI 的 `MessageScroller` —— 流式期间视口跟着最新内容走。
 *
 * 内容是**纯文本 + 打字机**（`useTypedText`）：没有逐条元素，也不是整段一次性铺满，
 * 而是每帧往外露一点，所以看到的是"字在流出来"。
 */
export function AutomationJobResults({ id }: { id: string }) {
    const tracked = automationSession.entry(id);
    const status = useAutomationSource(tracked.status);
    const text = useTypedText(tracked.data.text);
    const responseStatus = toResponseStatus(status);

    return (
        <MessageScroller
            data-results={id}
            className="h-[420px] rounded-xl border border-border"
            viewportClassName="p-3"
            label="任务结果流"
            busy={responseStatus === 'streaming'}>
            <StreamingResponse
                status={responseStatus}
                // 复制的是后台已经收到的全量文本，不是"此刻露出来的前缀"。
                onCopy={() => navigator.clipboard?.writeText(tracked.data.text.getSnapshot())}
                // 外层 MessageScroller 已经是 aria-live 日志区，这里不再重复播报。
                announce={false}>
                {text.length === 0 ? <p>等待任务内容。</p> : text}
            </StreamingResponse>
        </MessageScroller>
    );
}

/** job 状态 → beUI 响应状态：还在推进就是 streaming，失败或掉线是 error，其余都算收完。 */
function toResponseStatus({ state, connection }: AutomationStatus): StreamingResponseStatus {
    if (connection === 'failed' || state === 'failed') return 'error';
    return state === 'succeeded' || state === 'cancelled' ? 'complete' : 'streaming';
}
