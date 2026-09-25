import { useState } from 'react';
import { automationSession, useAutomationSession } from '@/features/automation/index.ts';

/**
 * 演示：渲染层发起请求 → 应用级任务在后台持续产出 → 页面渲染私有事件流。
 *
 * 任务和它的订阅都属于应用（automationSession），不属于这个组件：
 * 切走页面只是不再渲染，事件仍然被累积；切回来直接渲染累积结果。
 * 只有 reload 会丢累积内容（框架不重放事件），那时用 sessionStorage 里的 jobId 重连。
 */
export default function AutomationPage() {
    const [text, setText] = useState('hello world');
    const [count, setCount] = useState(100);
    const { status, items, dispatchMs, elapsedMs, error } = useAutomationSession();
    return (
        <div className="flex h-full flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center gap-2">
                <input className="w-64 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
                    value={text} placeholder="要重复发送的内容" onChange={event => setText(event.target.value)} />
                <input className="w-24 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
                    type="number" min={1} max={5000} value={count}
                    onChange={event => setCount(Math.max(1, Number(event.target.value) || 1))} />
                <button className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-40"
                    type="button" disabled={status === 'running'}
                    onClick={() => { void automationSession.start(text, count); }}>发送</button>
                <button className="rounded-md border border-border px-4 py-2 text-sm text-foreground disabled:opacity-40"
                    type="button" disabled={status !== 'running'}
                    onClick={() => { void automationSession.stop(); }}>停止</button>
            </div>
            <div className="text-xs text-muted-foreground">
                状态：{status} · 已收到 {items.length} 条
                {dispatchMs === null ? '' : ` · 提交耗时 ${dispatchMs}ms`}
                {elapsedMs === null ? '' : ` · 后台运行 ${elapsedMs}ms`}
            </div>
            {error && <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">{error}</div>}
            <ul className="min-h-0 flex-1 overflow-auto rounded-md border border-border bg-muted/30 p-3 font-mono text-xs text-foreground">
                {items.length === 0 ? <li className="text-muted-foreground">点击发送后接收当前任务的私有事件。</li> :
                    items.map(item => <li key={item.index}>#{String(item.index).padStart(3, '0')} {item.text}</li>)}
            </ul>
        </div>
    );
}
