import type { JobConnectionState, JobState } from '~/electron/thread/contract.ts';

export type { AutomationSnapshot, StreamItem } from '~/service/automation.events.ts';

/** 页面上两个互不相干的任务槽位；A 的流不会出现在 B 的视图里。 */
export type AutomationSlot = 'A' | 'B';

/**
 * 一个槽位"当前挂着哪个任务"。
 *
 * 控制区只订阅这三个字段，**不订阅流数据**：另一个任务刷 500 条也不会让输入框重渲染。
 */
export interface SlotView {
    /** 当前任务的 jobId；null 表示这个槽位还没提交过。 */
    id: string | null;
    /** 已经发出提交请求、还没拿到 job 句柄。 */
    pending: boolean;
    /** 提交或恢复失败时的可读错误。 */
    error: string | null;
}

/**
 * 一个任务的可见状态，来自 job 的状态通知（不是流事件）。
 *
 * `state` 是业务执行状态，`connection` 是"这条流还连着吗"：
 * 后台进程被杀时 state 还是 running，只有 connection 会变成 failed。
 */
export interface AutomationStatus {
    state: JobState;
    connection: JobConnectionState;
    /** 从点击到拿到 job 句柄的耗时。 */
    dispatchMs: number | null;
    /** 后台任务自己的运行耗时（业务上报，可能还没有）。 */
    elapsedMs: number | null;
    error: string | null;
}
