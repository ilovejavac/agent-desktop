import { useEffect, useRef, useState } from "react";

import { desktop, events } from "@/shared/lib/ipc.ts";

/**
 * 演示：渲染层发起请求 → 主进程在后台持续产出 → 事件推回来 → 页面上持续渲染。
 *
 * 两个要点：
 *   1. `produce()` 立即返回，UI 不会等产出结束（"不阻塞渲染"）。
 *   2. 回调**不能**当参数传过去（函数不可结构化克隆，过不了 IPC）。
 *      正确形态是：渲染层订阅事件，主进程主动 push —— 也就是把"第三个参数"
 *      换成 onIpcEvent 订阅。
 *
 * 另外：组件不能写成 async 函数（React 19 会把返回值当成"挂在未缓存的 promise 上"，
 * 于是最近的 Suspense 边界永远不结束）。异步一律 useEffect + useState，见 chat-input.tsx。
 */

interface StreamItem {
    index: number;
    text: string;
}

/** jobId 由渲染层生成 —— 这样订阅回调在第一条事件到达前就知道该收哪个任务，没有竞态 */
function newJobId(): string {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function AutomationPage() {
    const [text, setText] = useState("hello world");
    const [count, setCount] = useState(100);
    const [items, setItems] = useState<StreamItem[]>([]);
    const [status, setStatus] = useState<"idle" | "running" | "done" | "cancelled">("idle");
    const [elapsedMs, setElapsedMs] = useState<number | null>(null);
    const [dispatchMs, setDispatchMs] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    /** 当前任务 id：用来丢弃旧任务、别的窗口发来的事件 */
    const activeJob = useRef<string | null>(null);

    // 订阅只建立一次。别把订阅放进依赖会变的 effect —— 那会随每次状态更新重复注册
    useEffect(() => {
        // 订阅一次，返回的取消函数直接当 effect cleanup。
        // 多个组件订阅同一个事件时，底层只会注册一个 ipcRenderer 监听（见 ipc.ts 的引用计数注册表）
        const offItem = events.automation.item((payload) => {
            if (payload.jobId !== activeJob.current) return;
            setItems((prev) => [...prev, { index: payload.index, text: payload.text }]);
        });

        const offDone = events.automation.done((payload) => {
            if (payload.jobId !== activeJob.current) return;
            setElapsedMs(payload.elapsedMs);
            setStatus("done");
        });

        return () => {
            offItem();
            offDone();
        };
    }, []);

    const start = async (): Promise<void> => {
        const jobId = newJobId();
        activeJob.current = jobId;
        setItems([]);
        setElapsedMs(null);
        setError(null);
        setStatus("running");

        try {
            // 测一下"发起请求"本身花了多久 —— 它应该立刻返回，而不是等 100 条产出完
            const began = performance.now();
            await desktop.automation.produce(jobId, text, Math.max(1, Math.floor(count)));
            setDispatchMs(Math.round(performance.now() - began));
        } catch (cause) {
            // 必须自己接住：onClick={() => void start()} 里抛出的 rejection 没人处理，
            // 会变成 unhandled rejection 刷满控制台（浏览器预览下就是这个）
            setStatus("idle");
            setError(cause instanceof Error ? cause.message : String(cause));
        }
    };

    const stop = async (): Promise<void> => {
        const jobId = activeJob.current;
        if (!jobId) return;
        try {
            if (await desktop.automation.cancel(jobId)) setStatus("cancelled");
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
        }
    };

    return (
        <div className="flex h-full flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center gap-2">
                <input
                    className="w-64 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
                    value={text}
                    placeholder="要重复发送的内容"
                    onChange={(event) => setText(event.target.value)}
                />
                <input
                    className="w-24 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
                    type="number"
                    min={1}
                    max={5000}
                    value={count}
                    onChange={(event) => setCount(Math.max(1, Number(event.target.value) || 1))}
                />
                <button
                    className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-40"
                    type="button"
                    disabled={status === "running"}
                    onClick={() => void start()}
                >
                    发送
                </button>
                <button
                    className="rounded-md border border-border px-4 py-2 text-sm text-foreground disabled:opacity-40"
                    type="button"
                    disabled={status !== "running"}
                    onClick={() => void stop()}
                >
                    停止
                </button>
            </div>

            <div className="text-xs text-muted-foreground">
                状态：{status}
                {` · 已收到 ${items.length} 条`}
                {dispatchMs === null ? "" : ` · 发起请求耗时 ${dispatchMs}ms（应立即返回）`}
                {elapsedMs === null ? "" : ` · 主进程产出耗时 ${elapsedMs}ms`}
            </div>

            {error === null ? null : (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                    {error}
                </div>
            )}

            <ul className="min-h-0 flex-1 overflow-auto rounded-md border border-border bg-muted/30 p-3 font-mono text-xs text-foreground">
                {items.length === 0 ? (
                    <li className="text-muted-foreground">点「发送」后，主进程推来的数据会持续出现在这里。</li>
                ) : (
                    items.map((item) => (
                        <li key={item.index}>
                            #{String(item.index).padStart(3, "0")} {item.text}
                        </li>
                    ))
                )}
            </ul>
        </div>
    );
}
