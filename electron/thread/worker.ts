import { parentPort, workerData } from 'node:worker_threads';
import { loaders } from '~/ipc.workers.gen.ts';

if (!parentPort) throw new Error('thread worker requires parentPort');
const port = parentPort;
const group: string = workerData.group;
// Loading is lazy and per worker group: neither main nor utility executes business top-level code.
const load = Object.hasOwn(loaders, group) ? loaders[group]() : Promise.reject(new Error('UNKNOWN_GROUP'));
void load.catch(() => {});
port.on('message', async message => {
    if (message?.kind !== 'call') return;
    const { id, method, args } = message;
    try {
        const { default: handlers } = await load;
        if (!Object.hasOwn(handlers, method) || typeof handlers[method] !== 'function') throw new Error('UNKNOWN_METHOD');
        const value = await handlers[method](...args);
        port.postMessage({ kind: 'result', id, value });
    } catch (error) {
        port.postMessage({ kind: 'result', id, error: {
            code: 'HANDLER_ERROR', message: error instanceof Error ? error.message : String(error),
        } });
    }
});
