import { monitorEventLoopDelay } from "node:perf_hooks";

/**
 * 主进程诊断：把"卡了多久"和"是谁卡的"变成日志。
 *
 * 为什么需要：主进程是**单 JS 线程**，任何同步工作都会把窗口事件、菜单、
 * 以及**所有 IPC（包括主进程推给渲染层的事件流）**一起停住。
 * 没有这个监测，你只能靠用户说"有点卡"，然后猜。
 *
 * ⚠️ 下面两个信号是**不同**的东西，别混：
 *
 *   事件循环延迟（monitorMainThread）
 *       真的把应用冻住了多少毫秒。**只有这个是"用户感觉到卡"的原因。**
 *
 *   单个 handler 耗时（register.ts 里测）
 *       某个 IPC 方法从进到出花了多久，**含异步等待**（比如一次 3 秒的网络请求）。
 *       慢 ≠ 卡。它回答的是另一个问题："这个活该不该挪出主进程"。
 *
 * 阈值参考：>16ms 已经在偷帧，>100ms 用户能感觉到，>1s 就是"卡住"。
 */

/** 事件循环被持续占用超过这个时长就报警 */
export const LOOP_LAG_WARN_MS = 100;

/** 单个 IPC handler 超过这个时长就点名 */
export const SLOW_HANDLER_WARN_MS = 100;

const NS_PER_MS = 1e6;

/**
 * 开始监测事件循环延迟。返回停止函数。
 *
 * 实测语义（Node 24）：
 *   - 无样本时 `max` 是 0（可以安全读），但 `min` 是 Number.MAX_SAFE_INTEGER（别直接用）
 *   - 空闲基线约等于 resolution + 1ms，所以阈值必须远高于分辨率，
 *     否则全是噪声。默认 resolution=10、阈值 100ms，安全。
 *   - 真阻塞 300ms 会被报成约 304ms
 */
export function monitorMainThread(options?: {
    /** 观察窗口，默认 1s */
    intervalMs?: number;
    /** 超过多少毫秒算卡顿，默认 LOOP_LAG_WARN_MS */
    warnMs?: number;
    /** 分辨率，默认 10ms（越小越灵敏、开销略高，但基线也越高） */
    resolutionMs?: number;
    /** 自定义处理，默认打 console.warn */
    onLag?: (maxMs: number) => void;
}): () => void {
    const intervalMs = options?.intervalMs ?? 1000;
    const warnMs = options?.warnMs ?? LOOP_LAG_WARN_MS;
    const onLag =
        options?.onLag ??
        ((maxMs: number) => {
            console.warn(
                `[main] 事件循环被卡 ${maxMs.toFixed(0)}ms —— 有同步代码占着 JS 线程。` +
                    `常见来源：node:sqlite 查询（同步 API）、*Sync 文件操作、大 JSON.parse、紧凑的长 for 循环。`,
            );
        });

    const histogram = monitorEventLoopDelay({ resolution: options?.resolutionMs ?? 10 });
    histogram.enable();

    const timer = setInterval(() => {
        const maxMs = histogram.max / NS_PER_MS;
        // 不管是否报警都要 reset，否则最大值会一直累积、之后永远在报警
        histogram.reset();
        if (!Number.isFinite(maxMs) || maxMs < warnMs) return;
        onLag(maxMs);
    }, intervalMs);

    // 别让监测本身成为"进程退不掉"的原因
    timer.unref();

    return () => {
        clearInterval(timer);
        histogram.disable();
    };
}
