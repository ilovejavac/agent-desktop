import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { threadGroups } from '~/service.generated.ts';
import { Scheduler } from './pool.ts';
import { TaskTable, fail, terminal, type TaskRecord } from './task-table.ts';
import { TaskStream } from './task-stream.ts';

const parent = process.parentPort;
if (!parent) throw new Error('utilityProcess parentPort required');
const group = process.argv[2];
const generation = process.argv[3];
if (!threadGroups.includes(group) || !generation) throw new Error('UNKNOWN_GROUP');
interface Connection { key: string; port: Electron.MessagePortMain; subscriptions: Set<string>; ids: Set<number> }
interface LiveTask { record: TaskRecord; stream: TaskStream; watchers: Set<Connection>; activationOwner?: Connection; gate: Promise<void>; activate(): void }
const connections = new Map<number, Connection>();
const table = new TaskTable(group, generation);
const tasks = new Map<string, LiveTask>();
let taskMethods = new Set<string>();
let stopping = false;
const errorData = (error: any) => ({ code: String(error?.code ?? error?.message ?? 'THREAD_ERROR'), message: String(error?.message ?? error) });
function send(connection: Connection, message: unknown): void { connection.port.postMessage(message); }
function validEvent(channel: unknown): channel is string { return typeof channel === 'string' && channel.startsWith(`${group}:`) && channel.endsWith(':events'); }
const scheduler = new Scheduler(
    () => new Worker(path.join(__dirname, 'thread-worker.cjs'), { workerData: { group } }),
    (message, reply) => {
        if (!validEvent(message.channel)) { reply?.({ kind: 'emit-ack', sequence: message.sequence, error: 'EVENT_WRONG_MODULE' }); return; }
        if (message.kind === 'task-event' || message.kind === 'emit-reserve') {
            const task = tasks.get(message.jobId);
            if (!task || task.record.execution !== message.id) { reply?.({ kind: 'emit-ack', sequence: message.sequence, error: 'JOB_EXPIRED' }); return; }
            void task.gate.then(() => {
                if (message.kind === 'emit-reserve') return task.stream.reserve(message.bytes);
                task.stream.deliver(message.credit, message.data);
                return undefined;
            }).then(
                credit => reply?.({ kind: 'emit-ack', sequence: message.sequence, credit }),
                error => reply?.({ kind: 'emit-ack', sequence: message.sequence, error: errorData(error).code }),
            );
        } else for (const connection of connections.values()) if (connection.subscriptions.has(message.channel)) {
            try { send(connection, { kind: 'event', channel: message.channel, payload: message.payload }); } catch { /* port close detaches */ }
        }
    });
function disconnect(connection: Connection) {
    connection.subscriptions.clear();
    for (const task of tasks.values()) {
        task.stream.unsubscribe(connection.key);
        task.watchers.delete(connection);
        if (task.activationOwner === connection) task.activate();
    }
    connection.port.close();
}
function detach(id: number) { const connection = connections.get(id); if (connection) { connections.delete(id); disconnect(connection); } }
function setState(task: LiveTask, state: 'running' | 'cancelling') {
    task.record.state = state;
    for (const connection of task.watchers) {
        try { send(connection, { kind: 'task-state', jobId: task.record.id, state }); } catch { /* detached caller */ }
    }
}
function finish(task: LiveTask, value: unknown, error?: unknown) {
    table.finish(task.record, value, error ? errorData(error) : undefined);
    const result = { kind: 'task-end', jobId: task.record.id, state: task.record.state, value,
        error: task.record.state === 'cancelled' ? { code: 'ABORT_ERR', message: 'Task cancelled' } : error ? errorData(error) : undefined };
    for (const connection of task.watchers) try { send(connection, result); } catch { /* detached caller */ }
    task.stream.close(); task.activate(); tasks.delete(task.record.id);
}
function submit(connection: Connection, method: string, args: unknown[]) {
    const record = table.create(method);
    const { promise: gate, resolve: activate } = Promise.withResolvers<void>();
    const task: LiveTask = { record, stream: new TaskStream(), watchers: new Set([connection]), activationOwner: connection, gate,
        activate: () => { task.activationOwner = undefined; activate(); } };
    tasks.set(record.id, task);
    try {
        const result = scheduler.submit(method, args, { jobId: record.id, started(execution) { record.execution = execution; setState(task, 'running'); } });
        void result.then(value => finish(task, value), error => finish(task, undefined, error));
    } catch (error) { task.activate(); tasks.delete(record.id); table.records.delete(record.id); throw error; }
    return { kind: 'task-accepted', jobId: record.id, state: record.state };
}
function active(id: string) {
    const record = table.get(id);
    if (terminal(record.state)) throw fail('JOB_TERMINAL');
    const task = tasks.get(id);
    if (!task) throw fail('JOB_EXPIRED');
    return task;
}
parent.on('message', ({ data, ports }) => {
    if (data?.kind === 'shutdown') {
        stopping = true;
        for (const task of tasks.values()) {
            if (task.record.state === 'running') setState(task, 'cancelling');
            task.stream.cancel(); task.activate();
        }
        void scheduler.shutdown().then(() => {
            for (const id of connections.keys()) detach(id);
            parent.postMessage({ kind: 'stopped' });
        });
        return;
    }
    if (data?.kind === 'detach') { detach(data.id); return; }
    if (data?.kind !== 'connect' || !ports[0]) return;
    const port = ports[0];
    if (stopping) { port.close(); return; }
    detach(data.id);
    const connection: Connection = { key: `${data.id}/${data.nonce}`, port, subscriptions: new Set(), ids: new Set() };
    connections.set(data.id, connection);
    port.on('close', () => { if (connections.get(data.id) === connection) connections.delete(data.id); disconnect(connection); });
    port.on('message', ({ data: message }) => {
        if (!message || stopping) return;
        if (message.kind === 'ack') { tasks.get(message.jobId)?.stream.ack(connection.key, message.sequence); return; }
        if (message.kind === 'activate') {
            const task = tasks.get(message.jobId);
            if (task?.activationOwner === connection) task.activate();
            return;
        }
        if (message.kind === 'subscribe' || message.kind === 'unsubscribe') {
            if (validEvent(message.channel)) {
                if (message.kind === 'subscribe') connection.subscriptions.add(message.channel);
                else connection.subscriptions.delete(message.channel);
            }
            return;
        }
        if (!Number.isSafeInteger(message.id) || message.id < 1 || connection.ids.has(message.id)) return;
        connection.ids.add(message.id);
        const reply = (value?: unknown, error?: unknown, accepted = false) => {
            connection.ids.delete(message.id);
            if (connections.get(data.id) !== connection) return;
            try { send(connection, accepted ? { ...(value as object), id: message.id } :
                { kind: 'result', id: message.id, value, ...(error ? { error: errorData(error) } : {}) }); }
            catch { detach(data.id); }
        };
        try {
            if (message.kind === 'call') {
                if (message.group !== group || typeof message.method !== 'string' || !Array.isArray(message.args)) throw fail('INVALID_CALL');
                if (taskMethods.has(message.method)) reply(submit(connection, message.method, message.args), undefined, true);
                else void scheduler.call(message.method, message.args).then(value => reply(value), error => reply(undefined, error));
            } else if (message.kind === 'abort') {
                const task = active(message.jobId);
                setState(task, 'cancelling'); task.stream.cancel(); task.activate(); scheduler.cancel(message.jobId); reply();
            } else if (message.kind === 'watch') {
                const record = table.get(message.jobId);
                if (terminal(record.state)) reply({ jobId: record.id, state: record.state, value: record.value,
                    error: record.error, resultUnavailable: !record.cached });
                else { tasks.get(record.id)!.watchers.add(connection); reply({ jobId: record.id, state: record.state }); }
            } else if (message.kind === 'task-subscribe') {
                const task = active(message.jobId);
                const jobId = message.jobId;
                const afterSequence = task.stream.subscribe(connection.key, event => send(connection, { ...(event as object), jobId }));
                reply({ afterSequence });
            } else if (message.kind === 'task-unsubscribe') {
                tasks.get(message.jobId)?.stream.unsubscribe(connection.key); reply();
            } else throw fail('INVALID_REQUEST');
        } catch (error) { reply(undefined, error); }
    });
    port.start();
});
void scheduler.initialize().then(methods => {
    if (stopping) return;
    taskMethods = new Set(methods);
    parent.postMessage({ kind: 'ready', group, generation, capacity: scheduler.capacity });
}, error => {
    if (stopping) return; // shutdown owns cleanup; interrupted startup is not a new process failure
    console.error('[thread:init]', error); process.exit(1);
});
