import { desktop } from '@/shared/lib/ipc.ts';
import { observeJobState } from '@/shared/lib/direct-client.ts';
import type { JobState } from '~/electron/thread/contract.ts';
import { BatchedValue } from './batched-value.ts';
import { AutomationData } from './data.ts';
import type { AutomationSlot, AutomationStatus, SlotView } from './types.ts';

/**
 * 普通 task 的应用级订阅与累计。start 提交任务后，item/done/state 监听留在本模块。
 * 组件卸载只解除 UI 观察；切回来读取同一份按 jobId 保存的 store。
 * 本演示不在 Renderer 重建后恢复旧任务，也不读取 Worker 快照。
 */
type AutomationJob = Awaited<ReturnType<typeof desktop.automation.stream>>;

/** 只有终态的任务不再需要订阅。 */
const TERMINAL_STATES: readonly JobState[] = ['succeeded', 'failed', 'cancelled'];
const isTerminal = (state: JobState): boolean => TERMINAL_STATES.includes(state);

/** 错误统一成一行文本（例如 `JOB_PROCESS_LOST: ...`），页面直接显示。 */
function describeError(cause: unknown): string {
    if (!(cause instanceof Error)) return String(cause);
    const code = (cause as { code?: string }).code;
    return code ? `${code}: ${cause.message}` : cause.message;
}

/** 后台产生 N 条、本地只留下 M 条：明确报出来，不用别的方式掩盖漏收。 */
function describeShortfall(received: number, total: number): string | null {
    return received === total ? null : `事件接收不完整：后台产生 ${total} 条，本地保留 ${received} 条。`;
}

/** 一个被跟踪的任务：远程句柄 + 本地累积 + 本地状态。 */
interface TrackedJob {
    job: AutomationJob;
    /** 这个任务收到的全部内容。 */
    data: AutomationData;
    /** 订阅源；字段变了才通知。 */
    status: BatchedValue<AutomationStatus>;
    current: AutomationStatus;
    /** attach 时挂上的所有退订函数；终态时全部执行。 */
    unsubscribers: (() => void)[];
}

/** jobId → 累积。模块级：切页不会清空它。 */
const jobs = new Map<string, TrackedJob>();

/** 一个槽位：当前视图 + 它的订阅源。控制区只订阅这里，不订阅流数据。 */
function makeSlot() {
    let view: SlotView = { id: null, pending: false, error: null };
    const source = new BatchedValue(() => view);
    return {
        get view(): SlotView {
            return view;
        },
        set(change: Partial<SlotView>): void {
            view = { ...view, ...change };
            source.mark(true); // 提交按钮的可用状态要立刻反映，不等下一帧
        },
        source,
    };
}
const slots: Record<AutomationSlot, ReturnType<typeof makeSlot>> = { A: makeSlot(), B: makeSlot() };

/** 状态只有真的变了才通知，避免 worker 反复上报同一状态导致无意义重渲染。 */
function updateStatus(tracked: TrackedJob, update: Partial<AutomationStatus>): void {
    const unchanged = Object.entries(update).every(([key, value]) => tracked.current[key as keyof AutomationStatus] === value);
    if (unchanged) return;
    tracked.current = { ...tracked.current, ...update };
    tracked.status.mark(true);
}

/**
 * 把一个新拿到的 job 接到模块上。
 *
 * 从这一刻起，这个任务的流就由本模块接收，和页面是否挂载无关。
 */
function attach(slot: AutomationSlot, job: AutomationJob, dispatchMs: number | null): void {
    const tracked: TrackedJob = {
        job,
        data: new AutomationData(),
        current: { state: job.state, connection: job.connection, error: null, dispatchMs, elapsedMs: null },
        // read 回调要等到 getSnapshot 才执行，所以这里引用 tracked 自身是安全的。
        status: new BatchedValue(() => tracked.current),
        unsubscribers: [],
    };

    // 同一个槽位换任务：先把旧任务的订阅退干净，免得两个 job 往同一份视图上灌数据。
    const previousId = slots[slot].view.id;
    if (previousId && previousId !== job.id) {
        const previous = jobs.get(previousId);
        if (previous) {
            for (const off of previous.unsubscribers.splice(0)) off();
            jobs.delete(previousId);
        }
    }

    jobs.set(job.id, tracked);
    slots[slot].set({ id: job.id, pending: false, error: null });

    if (!isTerminal(job.state)) {
        // 增量同步写入模块级 store，接收不依赖组件是否挂载。
        tracked.unsubscribers.push(job.events.item((item) => tracked.data.append(item)));
        // 业务完成信号：只用来补计时，终态由 result 兜底。
        tracked.unsubscribers.push(job.events.done((event) => updateStatus(tracked, { elapsedMs: event.elapsedMs })));
        // 状态变更走本地通知，不额外占一个线上订阅名额。
        tracked.unsubscribers.push(
            observeJobState(job, () =>
                updateStatus(tracked, {
                    state: job.state,
                    connection: job.connection,
                    error: job.recoveryError ? describeError(job.recoveryError) : null,
                }),
            ),
        );
    }

    void job.result
        .then(
            (value) => {
                // 只记录真实终态；不从结果重新生成条目掩盖漏收。
                const received = tracked.data.count.getSnapshot();
                updateStatus(tracked, {
                    state: job.state,
                    connection: job.connection,
                    elapsedMs: value.elapsedMs,
                    error: tracked.current.error ?? describeShortfall(received, value.total),
                });
            },
            (cause) => updateStatus(tracked, { state: job.state, connection: job.connection, error: describeError(cause) }),
        )
        .finally(() => {
            // 终态落地：先把合批里待发的通知立刻吐出来，再退掉所有订阅。
            tracked.data.flushPendingNotifications();
            tracked.status.flush();
            for (const off of tracked.unsubscribers.splice(0)) off();
        });
}

/** 页面用到的全部入口；数据累积和订阅都在模块里，页面只读。 */
export const automationSession = {
    /** 按 jobId 取模块级累积。 */
    entry(id: string): TrackedJob {
        const tracked = jobs.get(id);
        if (!tracked) throw new Error('AUTOMATION_NOT_FOUND');
        return tracked;
    },

    /** 槽位视图（当前 jobId / 提交中 / 错误），不含流数据。 */
    slot(slot: AutomationSlot): BatchedValue<SlotView> {
        return slots[slot].source;
    },

    /**
     * 在某个槽位提交一个新任务。
     *
     * 提交中，或已有一个还在跑且连接没坏的任务时不做任何事 ——
     * 想换任务得先"停止"，或者等它失败后手动重来。
     */
    async start(slot: AutomationSlot, text: string, count: number, intervalMs = 2): Promise<void> {
        const current = slots[slot].view;
        const previous = current.id ? jobs.get(current.id) : undefined;
        if (current.pending || (previous && !isTerminal(previous.job.state) && previous.job.connection !== 'failed')) return;

        slots[slot].set({ pending: true, error: null });
        const submittedAt = performance.now();
        try {
            const job = await desktop.automation.stream(`${slot}: ${text}`, Math.max(1, Math.floor(count)), intervalMs);
            attach(slot, job, Math.round(performance.now() - submittedAt));
        } catch (cause) {
            slots[slot].set({ pending: false, error: describeError(cause) });
        }
    },

    /** 用户主动取消当前任务。 */
    async stop(id: string): Promise<void> {
        const tracked = jobs.get(id);
        if (!tracked) return;
        try {
            await tracked.job.abort();
        } catch (cause) {
            updateStatus(tracked, { error: describeError(cause) });
        }
    },
};
