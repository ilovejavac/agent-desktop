import { parentPort, workerData } from 'node:worker_threads';
import { loaders } from '~/service.generated.ts?worker';
import { getSnapshotWork, isTask } from './contract.ts';
import { executionContext, snapshotSource, type Execution } from './context.ts';
if (!parentPort) throw new Error('thread worker requires parentPort');
const port = parentPort;
const group: string = workerData.group;
const load = Object.hasOwn(loaders, group) ? loaders[group]() : Promise.reject(new Error('UNKNOWN_GROUP'));
void load.then(({ default: handlers }) => port.postMessage({ kind: 'ready', tasks: Object.keys(handlers).filter(key => isTask(handlers[key])) }), error => { throw error; });
let active: { id: number; jobId: string; controller: AbortController; snapshots: ReturnType<typeof snapshotSource> } | undefined;
port.on('message', async message => {
    if (message?.kind === 'abort') {
        if (active && active.id === message.id && active.jobId === message.jobId) active.controller.abort();
        return;
    }
    if (message?.kind === 'snapshot') {
        const owner = active;
        try {
            if (!owner || owner.id !== message.id || owner.jobId !== message.jobId) throw Object.assign(new Error('JOB_SNAPSHOT_UNAVAILABLE'), { code: 'JOB_SNAPSHOT_UNAVAILABLE' });
            const snapshot = await owner.snapshots.read();
            // Capture bytes may be reused by the business reader. Do not detach them.
            port.postMessage({ kind: 'snapshot-result', controlId: message.controlId, id: message.id, jobId: message.jobId, snapshot });
        } catch (error) {
            port.postMessage({ kind: 'snapshot-result', controlId: message.controlId, id: message.id, jobId: message.jobId,
                error: { code: error instanceof Error && 'code' in error ? String(error.code) : 'JOB_SNAPSHOT_FAILED', message: String(error) } });
        }
        return;
    }
    if (message?.kind !== 'call') return;
    const { id, method, args, jobId } = message;
    // Calls may arrive while a lazily expanded worker is still importing its module.
    // Establish cancellation ownership before the first await, not after import completes.
    const controller = jobId ? new AbortController() : undefined;
    const execution: Execution | undefined = controller ? { id, jobId, signal: controller.signal, sequence: 0, closed: false } : undefined;
    const snapshots = execution ? snapshotSource(execution) : undefined;
    if (controller) active = { id, jobId, controller, snapshots: snapshots! };
    try {
        const { default: handlers } = await load;
        if (!Object.hasOwn(handlers, method) || typeof handlers[method] !== 'function') throw new Error('UNKNOWN_METHOD');
        const handler = handlers[method];
        let value: unknown;
        if (isTask(handler)) {
            if (!controller) throw new Error('TASK_ID_REQUIRED');
            controller.signal.throwIfAborted();
            const recoverable = getSnapshotWork(handler);
            value = await executionContext.run(execution!, () => recoverable ?
                recoverable(controller.signal, snapshots!.source, ...args) : handler(controller.signal, ...args));
        } else value = await handler(...args);
        port.postMessage({ kind: 'result', id, value });
    } catch (error) {
        const aborted = controller?.signal.aborted && (error === controller.signal.reason ||
            (error instanceof Error && (error.name === 'AbortError' || ('code' in error && error.code === 'ABORT_ERR'))));
        port.postMessage({ kind: 'result', id, error: {
            code: aborted ? 'ABORT_ERR' : error instanceof Error && 'code' in error ? String(error.code) : 'HANDLER_ERROR',
            message: error instanceof Error ? error.message : String(error),
        } });
    } finally { snapshots?.close(); if (active?.id === id) active = undefined; }
});
