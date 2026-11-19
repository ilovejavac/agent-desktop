import { parentPort, workerData } from 'node:worker_threads';
import { loaders } from '~/service.generated.ts?worker';
import { getSnapshotWork, isTask } from './contract.ts';
import { type Execution, executionContext, moduleContext, snapshotSource } from './context.ts';

if (!parentPort) throw new Error('thread worker requires parentPort');
const port = parentPort;
type Handlers = Record<string, (...args: any[]) => unknown>;
/**
 * 一个 worker 服务整个池，所以模块是**按调用**懒加载的。
 * 加载结果按模块缓存：同一个 worker 上，同模块的多次调用共享一份模块作用域。
 */
const loaded = new Map<string, Promise<{ default: Handlers }>>();
function load(group: string): Promise<{ default: Handlers }> {
    let pending = loaded.get(group);
    if (!pending) {
        pending = Object.hasOwn(loaders, group) ? loaders[group]() : Promise.reject(new Error('UNKNOWN_GROUP'));
        loaded.set(group, pending);
        pending.catch(() => loaded.delete(group));
    }
    return pending;
}
const activeJobs = new Map<number, {
    jobId: string;
    controller: AbortController;
    snapshots: ReturnType<typeof snapshotSource>;
}>();
// 池模式下 worker 不属于任何模块，立刻 ready，模块按调用懒加载。
// 用 workerData 固定了模块的场景（单元测试、单模块 worker）保留启动即加载与任务清单上报。
const presetGroup = (workerData as { group?: string } | undefined)?.group;
if (presetGroup && Object.hasOwn(loaders, presetGroup)) {
    void load(presetGroup).then(
        ({ default: handlers }) => port.postMessage({ kind: 'ready', tasks: Object.keys(handlers).filter((key) => isTask(handlers[key])) }),
        (error) => {
            throw error;
        },
    );
} else port.postMessage({ kind: 'ready', tasks: [] });
port.on('message', async (message) => {
    if (message?.kind === 'abort') {
        const owner = activeJobs.get(message.id);
        if (owner && owner.jobId === message.jobId) owner.controller.abort();
        return;
    }
    if (message?.kind === 'snapshot') {
        const owner = activeJobs.get(message.id);
        try {
            if (!owner || owner.jobId !== message.jobId)
                throw Object.assign(new Error('JOB_SNAPSHOT_UNAVAILABLE'), { code: 'JOB_SNAPSHOT_UNAVAILABLE' });
            const snapshot = await owner.snapshots.read();
            // Capture bytes may be reused by the business reader. Do not detach them.
            port.postMessage({ kind: 'snapshot-result', controlId: message.controlId, id: message.id, jobId: message.jobId, snapshot });
        } catch (error) {
            port.postMessage({
                kind: 'snapshot-result',
                controlId: message.controlId,
                id: message.id,
                jobId: message.jobId,
                error: {
                    code: error instanceof Error && 'code' in error ? String(error.code) : 'JOB_SNAPSHOT_FAILED',
                    message: String(error),
                },
            });
        }
        return;
    }
    if (message?.kind !== 'call') return;
    const { id, method, args, jobId } = message;
    // 池模式按调用带 group；单元测试直接 workerData 固定一个模块。
    const group = message.group ?? (workerData as { group?: string } | undefined)?.group;
    // Calls may arrive while a lazily expanded worker is still importing its module.
    // Establish cancellation ownership before the first await, not after import completes.
    const controller = jobId ? new AbortController() : undefined;
    const execution: Execution | undefined = controller ? { id, jobId, signal: controller.signal, sequence: 0, closed: false } : undefined;
    const snapshots = execution ? snapshotSource(execution) : undefined;
    if (controller) activeJobs.set(id, { jobId, controller, snapshots: snapshots! });
    try {
        if (typeof group !== 'string' || !Object.hasOwn(loaders, group)) throw new Error('UNKNOWN_GROUP');
        const { default: handlers } = await load(group);
        if (!Object.hasOwn(handlers, method) || typeof handlers[method] !== 'function') throw new Error('UNKNOWN_METHOD');
        const handler = handlers[method];
        let value: unknown;
        // moduleContext 决定 emit 走哪个模块的频道；task 的 execution 再叠一层。
        if (isTask(handler)) {
            if (!controller)
                throw Object.assign(
                    new Error(
                        'task(...) 被当成普通调用：检查该模块的 task 是否被扫描器识别（必须写成 `foo: task(...)`，' +
                            '或 `const foo = task(...)` 后直接放进 export default；用工厂函数返回 task 的写法扫描不到）',
                    ),
                    { code: 'TASK_ID_REQUIRED' },
                );
            controller.signal.throwIfAborted();
            const recoverable = getSnapshotWork(handler);
            value = await moduleContext.run(group, () =>
                executionContext.run(execution!, () =>
                    recoverable ? recoverable(controller.signal, snapshots!.source, ...args) : handler(controller.signal, ...args),
                ),
            );
        } else value = await moduleContext.run(group, () => handler(...args));
        port.postMessage({ kind: 'result', id, value });
    } catch (error) {
        const aborted =
            controller?.signal.aborted &&
            (error === controller.signal.reason ||
                (error instanceof Error && (error.name === 'AbortError' || ('code' in error && error.code === 'ABORT_ERR'))));
        port.postMessage({
            kind: 'result',
            id,
            error: {
                code: aborted ? 'ABORT_ERR' : error instanceof Error && 'code' in error ? String(error.code) : 'HANDLER_ERROR',
                message: error instanceof Error ? error.message : String(error),
            },
        });
    } finally {
        snapshots?.close();
        activeJobs.delete(id);
    }
});
