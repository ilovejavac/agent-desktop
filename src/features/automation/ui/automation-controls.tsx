import { useState } from 'react';
import { automationSession } from '../model/session.ts';
import type { AutomationSlot } from '../model/types.ts';
import { useAutomationSlot, useAutomationSource } from '../use-automation.ts';
import { buttonClass, inputClass } from './classes.ts';

const MAX_ITEMS = 5000;
const RUNNING_STATES = ['queued', 'running', 'cancelling'];

function clampCount(value: string): number {
    return Math.max(1, Math.min(MAX_ITEMS, Number(value) || 1));
}

/**
 * 一个槽位的控制区：内容 + 条数 + 开始/停止/重新开始。
 *
 * 这里**只**订阅槽位视图（当前 jobId / 提交中 / 错误），不订阅流数据 ——
 * 所以另一个任务刷 500 条也不会让这块重渲染（有 Profiler 回归守着）。
 */
export function AutomationControls({ slot }: { slot: AutomationSlot }) {
    const [text, setText] = useState(slot === 'A' ? '晨间计划' : '晚间回顾');
    const [count, setCount] = useState(1000);
    const [intervalMs, setIntervalMs] = useState(2);
    const view = useAutomationSlot(slot);

    return (
        <section className="flex flex-wrap items-end gap-3 rounded-xl border border-border p-4" data-controls={slot}>
            <div className="w-full"><strong className="text-sm">任务 {slot}</strong><p className="mt-1 text-xs text-muted-foreground">独立执行、独立累计，停止此任务不影响另一个。</p></div>
            <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs text-muted-foreground">模拟内容
            <input
                className={inputClass}
                aria-label={`任务 ${slot} 内容`}
                value={text}
                onChange={event => setText(event.target.value)}
            />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">条目数量
            <input
                className={`${inputClass} w-24`}
                aria-label={`任务 ${slot} 条数`}
                type="number"
                min={1}
                max={MAX_ITEMS}
                value={count}
                onChange={event => setCount(clampCount(event.target.value))}
            />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">发送节奏
                <select className={inputClass} aria-label={`任务 ${slot} 发送节奏`} value={intervalMs} onChange={event => setIntervalMs(Number(event.target.value))}>
                    <option value={2}>快速 · 2 ms / 条</option>
                    <option value={20}>观察 · 20 ms / 条</option>
                    <option value={80}>慢速 · 80 ms / 条</option>
                </select>
            </label>
            <div className="flex w-full gap-2">
            {view.id
                ? <RunningControls id={view.id} slot={slot} text={text} count={count} intervalMs={intervalMs} pending={view.pending} />
                : (
                    <button
                        type="button"
                        className={buttonClass}
                        data-start={slot}
                        disabled={view.pending}
                        onClick={() => void automationSession.start(slot, text, count, intervalMs)}
                    >开始 {slot}</button>
                )}
            </div>
            {view.error && <span className="text-xs text-destructive">{view.error} · 可手动重新开始</span>}
        </section>
    );
}

/**
 * 已经有任务时的按钮。
 *
 * 这里的禁用条件就是"后台状态机"的可视化：
 *   - 还在跑且连接正常：不能重新开始，只能停止；
 *   - 连接已经 failed（后台丢了）：能重新开始；
 *   - 终态：可以重新开始，没什么可停的。
 */
function RunningControls({ id, slot, text, count, intervalMs, pending }: {
    id: string;
    slot: AutomationSlot;
    text: string;
    count: number;
    intervalMs: number;
    pending: boolean;
}) {
    const status = useAutomationSource(automationSession.entry(id).status);
    const running = RUNNING_STATES.includes(status.state);
    const lost = status.connection === 'failed';

    return (
        <>
            <button
                type="button"
                className={buttonClass}
                data-start={slot}
                disabled={pending || (running && !lost)}
                onClick={() => void automationSession.start(slot, text, count, intervalMs)}
            >重新开始 {slot}</button>
            <button
                type="button"
                className={buttonClass}
                data-stop={slot}
                disabled={!running}
                onClick={() => void automationSession.stop(id)}
            >停止 {slot}</button>
        </>
    );
}
