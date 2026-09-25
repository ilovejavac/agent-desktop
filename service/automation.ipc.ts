import {emit} from "~/electron/thread/events.ts";
import {thread} from "~/electron/thread/contract.ts";
import {threadJobs, type ThreadJob} from "~/electron/thread/jobs.ts";

/**
 * 演示"渲染层发起 → worker 持续产出 → utility 经 Port 推回渲染层"。
 *
 * 关键点是**不阻塞 UI**：
 *   - 渲染层 `await desktop.automation.produce(...)` 拿到的是**立即返回**的 jobId，
 *     真正的产出在后台跑，渲染层该渲染什么继续渲染什么。
 *   - worker 每一步之间 `await idle()` 让出事件循环 —— 如果写成同步 for 循环，
 *     会占住该 worker，影响它自己的后台任务；不会直接占用 main 的业务执行线程。
 *
 * jobId 由**渲染层**生成并传进来（不是主进程返回的）：
 * 这样渲染层在调用之前就知道了 id，不会出现"事件比 invoke 的返回值先到达"的竞态。
 */

/** 演示用的节奏：每步之间让出事件循环，100 条约 3 秒，肉眼能看到流式效果 */
const STEP_DELAY_MS = 30;

const idle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function produceAll(job: ThreadJob, text: string, count: number): Promise<void> {
    const jobId = job.id;
    const startedAt = Date.now();

    try {
        for (let index = 0; index < count; index++) {
            // 先等待再查共享取消状态；任意 worker 的 cancel 都能被观察到。
            if (index > 0) await idle(STEP_DELAY_MS);
            if (await job.isCancelled()) return;
            emit.automation.item({jobId, index, text});
        }
        emit.automation.done({jobId, total: count, elapsedMs: Date.now() - startedAt});
    } finally {
        await job.finish();
    }
}

export default thread({
    /** 只等共享登记确认，不等后台产出；renderer 仍得到 Promise<string>。 */
    produce: async (jobId: string, text: string, count: number): Promise<string> => {
        const total = Math.max(0, Math.floor(count));
        const job = await threadJobs.register(jobId);
        void produceAll(job, text, total).catch(error => console.error('[automation] background task failed', error));
        return jobId;
    },

    /** true 表示取消已登记，任务会在下一次协作检查时退出。 */
    cancel: (jobId: string): Promise<boolean> => threadJobs.cancel(jobId),
})
