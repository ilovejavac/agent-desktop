import { useState } from 'react';
import { automationSession } from '../model/session.ts';
import type { AutomationSlot } from '../model/types.ts';
import { useAutomationSlot, useAutomationSource } from '../use-automation.ts';

const MAX_ITEMS = 5000;
const RUNNING_STATES = ['queued', 'running', 'cancelling'];
const buttonClass = 'rounded-md border border-border px-3 py-2 text-sm disabled:opacity-40';
const inputClass = 'rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-ring';

/**
 * 一个槽位的控制区：内容 + 条数 + 节奏 + 开始/停止。
 *
 * 这里**只**订阅槽位视图（当前 jobId / 提交中 / 错误），不订阅流数据 ——
 * 所以另一个任务刷 500 条也不会让这块重渲染（有 Profiler 回归守着）。
 */
export function AutomationControls({ slot }: { slot: AutomationSlot }) {
    const [text, setText] = useState(slot === 'A' ? '晨间计划' : '晚间回顾');
    // 默认参数是给"看清打字效果"用的：80 ms/条 ≈ 225 字/秒，打字机刚好跟得上；
    // 想验证吞吐/隔离就把节奏选成极速档。
    const [count, setCount] = useState(300);
    const [intervalMs, setIntervalMs] = useState(80);
    const view = useAutomationSlot(slot);
    const start = (): void => void automationSession.start(slot, text, count, intervalMs);

    return (
        <section className="flex flex-wrap items-end gap-3 rounded-xl border border-border p-4" data-controls={slot}>
            <div className="w-full">
                <strong className="text-sm">任务 {slot}</strong>
                <p className="mt-1 text-xs text-muted-foreground">独立执行、独立累计，停止此任务不影响另一个。</p>
            </div>
            <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs text-muted-foreground">
                模拟内容
                <input
                    className={inputClass}
                    aria-label={`任务 ${slot} 内容`}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                条目数量
                <input
                    className={`${inputClass} w-24`}
                    aria-label={`任务 ${slot} 条数`}
                    type="number"
                    min={1}
                    max={MAX_ITEMS}
                    value={count}
                    onChange={(event) => setCount(Math.max(1, Math.min(MAX_ITEMS, Number(event.target.value) || 1)))}
                />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                发送节奏
                <select
                    className={inputClass}
                    aria-label={`任务 ${slot} 发送节奏`}
                    value={intervalMs}
                    onChange={(event) => setIntervalMs(Number(event.target.value))}>
                    <option value={80}>流式 · 80 ms / 条</option>
                    <option value={20}>快速 · 20 ms / 条</option>
                    <option value={2}>极速 · 2 ms / 条</option>
                </select>
            </label>
            <div className="flex w-full gap-2">
                {view.id ? (
                    <JobActions id={view.id} slot={slot} pending={view.pending} start={start} />
                ) : (
                    <button type="button" className={buttonClass} data-start={slot} disabled={view.pending} onClick={start}>
                        开始 {slot}
                    </button>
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
function JobActions({ id, slot, pending, start }: { id: string; slot: AutomationSlot; pending: boolean; start: () => void }) {
    const status = useAutomationSource(automationSession.entry(id).status);
    const running = RUNNING_STATES.includes(status.state);
    const lost = status.connection === 'failed';

    return (
        <>
            <button type="button" className={buttonClass} data-start={slot} disabled={pending || (running && !lost)} onClick={start}>
                重新开始 {slot}
            </button>
            <button
                type="button"
                className={buttonClass}
                data-stop={slot}
                disabled={!running}
                onClick={() => void automationSession.stop(id)}>
                停止 {slot}
            </button>
        </>
    );
}
