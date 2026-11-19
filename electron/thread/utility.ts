import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { deserialize } from 'node:v8';
import type { TaskCursor } from './contract.ts';
import { taskMethods, threadGroups } from '~/service.generated.ts';
import { Scheduler } from './pool.ts';
import { groupsOfPool, poolFor, poolIdsFor } from './pools.ts';
import { fail, moduleOfJob, type TaskRecord, TaskTable, terminal } from './task-table.ts';
import { TaskStream } from './task-stream.ts';

const parent = process.parentPort;
if (!parent) throw new Error('utilityProcess parentPort required');
const poolId = process.argv[2];
const generation = process.argv[3];
if (!generation || !poolIdsFor(threadGroups).includes(poolId)) throw new Error('UNKNOWN_POOL');
/** 这个池承载哪些模块。事件频道、任务表、worker 加载都要按模块区分。 */
const poolGroups = new Set(groupsOfPool(poolId, threadGroups));
const pool = poolFor(poolId);
interface Connection {
    key: string;
    clientId: number;
    group: string;
    port: Electron.MessagePortMain;
    subscriptions: Set<string>;
    taskSubscriptions: Map<string, string>;
    ids: Set<number>;
}
interface LiveTask {
    table: TaskTable;
    record: TaskRecord;
    stream: TaskStream;
    watchers: Set<Connection>;
}
// 一个池承载多个模块：同一个 renderer 会对每个模块各建一条 port，所以 key 必须是「客户端 + 模块」。
const connections = new Map<string, Connection>();
/** 一个池里有多个模块，各自一张任务表：jobId 仍然带模块名。 */
const tables = new Map<string, TaskTable>();
const tasks = new Map<string, LiveTask>();
let stopping = false;
const errorData = (error: any) => ({
    code: String(error?.code ?? error?.message ?? 'THREAD_ERROR'),
    message: String(error?.message ?? error),
});
function tableFor(group: string): TaskTable {
    let table = tables.get(group);
    if (!table) {
        table = new TaskTable(group, generation);
        tables.set(group, table);
    }
    return table;
}
function send(connection: Connection, message: unknown): void {
    connection.port.postMessage(message);
}
function groupOfChannel(channel: string): string {
    return channel.slice(0, channel.indexOf(':'));
}
function validEvent(channel: unknown): channel is string {
    if (typeof channel !== 'string' || !channel.endsWith(':events')) return false;
    const group = groupOfChannel(channel);
    return Boolean(group) && poolGroups.has(group) && channel.startsWith(`${group}:`);
}
function subscriptionKey(connection: Connection, token: string): string {
    return `${connection.key}/${token}`;
}
function subscriptionToken(value: unknown): string {
    if (value === undefined) return 'legacy';
    if (typeof value !== 'string' || !value.length) throw fail('INVALID_SUBSCRIPTION');
    return value;
}
function replaceSubscription(connection: Connection, task: LiveTask, token: string): string {
    const previous = connection.taskSubscriptions.get(task.record.id);
    if (previous && previous !== token) task.stream.unsubscribe(subscriptionKey(connection, previous));
    connection.taskSubscriptions.set(task.record.id, token);
    return subscriptionKey(connection, token);
}
const scheduler = new Scheduler(
    () => new Worker(path.join(__dirname, 'thread-worker.mjs'), { resourceLimits: pool.workerLimits }),
    (message, reply) => {
        if (!validEvent(message.channel)) {
            reply?.({ kind: 'emit-ack', sequence: message.sequence, error: 'EVENT_WRONG_MODULE' });
            return;
        }
        if (message.kind === 'task-event') {
            const task = tasks.get(message.jobId);
            if (!task || task.record.execution !== message.id) {
                reply?.({ kind: 'emit-ack', sequence: message.sequence, error: 'JOB_EXPIRED' });
                return;
            }
            try {
                if (message.eventSequence !== task.stream.cursor().sequence + 1) throw fail('INVALID_EVENT_SEQUENCE');
                task.stream.accept(message.data);
                reply?.({ kind: 'emit-ack', sequence: message.sequence });
            } catch (error) {
                reply?.({ kind: 'emit-ack', sequence: message.sequence, error: errorData(error).code });
            }
        } else
            for (const connection of connections.values())
                if (connection.subscriptions.has(message.channel)) {
                    try {
                        send(connection, { kind: 'event', channel: message.channel, payload: message.payload });
                    } catch {
                        /* port close detaches */
                    }
                }
    },
    pool,
);
function disconnect(connection: Connection) {
    connection.subscriptions.clear();
    for (const task of tasks.values()) {
        const token = connection.taskSubscriptions.get(task.record.id);
        if (token) task.stream.unsubscribe(subscriptionKey(connection, token));
        task.watchers.delete(connection);
    }
    connection.taskSubscriptions.clear();
    connection.port.close();
}
function connectionKey(clientId: number, group: string): string {
    return `${clientId}/${group}`;
}
function detachKey(key: string) {
    const connection = connections.get(key);
    if (connection) {
        connections.delete(key);
        disconnect(connection);
    }
}
/** 一个 renderer 断开时，它在所有模块上的连接都要摘掉。 */
function detachClient(clientId: number) {
    for (const [key, connection] of [...connections]) if (connection.clientId === clientId) detachKey(key);
}
function setState(task: LiveTask, state: 'running' | 'cancelling') {
    task.record.state = state;
    for (const connection of task.watchers) {
        try {
            send(connection, { kind: 'task-state', jobId: task.record.id, state });
        } catch {
            /* detached caller */
        }
    }
}
function finish(task: LiveTask, value: unknown, error?: unknown) {
    task.table.finish(task.record, value, error ? errorData(error) : undefined);
    const result = {
        kind: 'task-end',
        jobId: task.record.id,
        state: task.record.state,
        value,
        error: task.record.state === 'cancelled' ? { code: 'ABORT_ERR', message: 'Task cancelled' } : error ? errorData(error) : undefined,
    };
    for (const connection of task.watchers)
        try {
            send(connection, result);
        } catch {
            /* detached caller */
        }
    for (const connection of connections.values()) connection.taskSubscriptions.delete(task.record.id);
    task.stream.close();
    tasks.delete(task.record.id);
}
function submit(connection: Connection, method: string, args: unknown[]) {
    const table = tableFor(connection.group);
    const record = table.create(method);
    const task: LiveTask = {
        table,
        record,
        stream: new TaskStream(undefined, undefined, record.id, generation),
        watchers: new Set([connection]),
    };
    tasks.set(record.id, task);
    try {
        const result = scheduler.submit(record.method, args, {
            jobId: record.id,
            group: connection.group,
            started(execution) {
                record.execution = execution;
                setState(task, 'running');
            },
        });
        void result.then(
            (value) => finish(task, value),
            (error) => finish(task, undefined, error),
        );
    } catch (error) {
        finish(task, undefined, error);
        throw error;
    }
    return { kind: 'task-accepted', jobId: record.id, state: record.state };
}
function active(id: string) {
    const record = tableFor(moduleOfJob(id)).get(id);
    if (terminal(record.state)) throw fail('JOB_TERMINAL');
    const task = tasks.get(id);
    if (!task) throw fail('JOB_EXPIRED');
    return task;
}
function isTaskMethod(group: string, method: string): boolean {
    return taskMethods[group]?.includes(method) ?? false;
}
parent.on('message', ({ data, ports }) => {
    if (data?.kind === 'shutdown') {
        stopping = true;
        for (const task of tasks.values()) {
            if (task.record.state === 'running') setState(task, 'cancelling');
            task.stream.cancel();
        }
        void scheduler.shutdown().then(() => {
            for (const key of [...connections.keys()]) detachKey(key);
            parent.postMessage({ kind: 'stopped' });
        });
        return;
    }
    if (data?.kind === 'detach') {
        detachClient(data.id);
        return;
    }
    if (data?.kind !== 'connect' || !ports[0]) return;
    const port = ports[0];
    if (stopping || typeof data.group !== 'string' || !poolGroups.has(data.group)) {
        port.close();
        return;
    }
    const key = connectionKey(data.id, data.group);
    detachKey(key);
    const connection: Connection = {
        key: `${data.id}/${data.nonce}`,
        clientId: data.id,
        group: data.group,
        port,
        subscriptions: new Set(),
        taskSubscriptions: new Map(),
        ids: new Set(),
    };
    connections.set(key, connection);
    port.on('close', () => {
        if (connections.get(key) === connection) detachKey(key);
    });
    port.on('message', ({ data: message }) => {
        if (!message || stopping || connections.get(key) !== connection) return;
        if (message.kind === 'ack') {
            const token = connection.taskSubscriptions.get(message.jobId);
            if (token && token === (message.subscriptionId ?? 'legacy'))
                tasks.get(message.jobId)?.stream.ack(subscriptionKey(connection, token), message.sequence);
            return;
        }
        if (message.kind === 'activate') return; // compatibility with existing renderers; never gates business execution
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
            if (connections.get(key) !== connection) return;
            try {
                send(
                    connection,
                    accepted
                        ? { ...(value as object), id: message.id }
                        : { kind: 'result', id: message.id, value, ...(error ? { error: errorData(error) } : {}) },
                );
            } catch {
                detachKey(key);
            }
        };
        try {
            if (message.kind === 'call') {
                if (message.group !== connection.group || typeof message.method !== 'string' || !Array.isArray(message.args))
                    throw fail('INVALID_CALL');
                if (isTaskMethod(connection.group, message.method))
                    reply(submit(connection, message.method, message.args), undefined, true);
                else
                    void scheduler.call(message.method, message.args, connection.group).then(
                        (value) => reply(value),
                        (error) => reply(undefined, error),
                    );
            } else if (message.kind === 'abort') {
                const task = active(message.jobId);
                setState(task, 'cancelling');
                task.stream.cancel();
                scheduler.cancel(message.jobId);
                reply();
            } else if (message.kind === 'watch') {
                const record = tableFor(moduleOfJob(message.jobId)).get(message.jobId);
                if (terminal(record.state))
                    reply({
                        jobId: record.id,
                        state: record.state,
                        value: record.value,
                        error: record.error,
                        resultUnavailable: !record.cached,
                    });
                else {
                    tasks.get(record.id)!.watchers.add(connection);
                    reply({ jobId: record.id, state: record.state });
                }
            } else if (message.kind === 'task-subscribe') {
                const task = active(message.jobId);
                const jobId = message.jobId;
                const token = subscriptionToken(message.subscriptionId);
                const subscription = replaceSubscription(connection, task, token);
                const afterSequence = task.stream.subscribe(subscription, (event) =>
                    send(connection, { ...(event as object), jobId, subscriptionId: token }),
                );
                reply({ afterSequence, cursor: task.stream.cursor(), subscriptionId: token });
            } else if (message.kind === 'task-resume') {
                const task = active(message.jobId);
                const jobId = task.record.id;
                const token = subscriptionToken(message.subscriptionId);
                // 注意不要用 `key`：外层 `key` 是连接键，遮蔽它会让 current() 判断错连接。
                const subscription = replaceSubscription(connection, task, token);
                const deliver = (event: unknown) => send(connection, { ...(event as object), jobId, subscriptionId: token });
                task.stream.prepare(subscription, deliver);
                const current = () =>
                    connections.get(key) === connection && tasks.get(jobId) === task && connection.taskSubscriptions.get(jobId) === token;
                void (async () => {
                    let cursor: TaskCursor = message.after ?? task.stream.cursor(0);
                    let snapshot: unknown;
                    let hasSnapshot = Boolean(message.snapshot);
                    try {
                        task.stream.validate(cursor);
                    } catch (error) {
                        if (errorData(error).code !== 'JOB_REPLAY_EXPIRED') throw error;
                        hasSnapshot = true;
                    }
                    if (hasSnapshot) {
                        const cut = await scheduler.snapshot(jobId);
                        cursor = task.stream.cursor(cut.sequence);
                        // Reading may have allowed another full window to pass. Fail explicitly.
                        task.stream.validate(cursor);
                        snapshot = deserialize(cut.data);
                    }
                    if (!current()) throw fail('JOB_SUBSCRIPTION_REPLACED');
                    reply({ cursor, subscriptionId: token, hasSnapshot, ...(hasSnapshot ? { snapshot } : {}) });
                    task.stream.resume(subscription, deliver, cursor);
                })().catch((error) => {
                    if (current()) {
                        task.stream.unsubscribe(subscription);
                        connection.taskSubscriptions.delete(jobId);
                    }
                    reply(undefined, error);
                });
            } else if (message.kind === 'task-unsubscribe') {
                const token = subscriptionToken(message.subscriptionId);
                if (connection.taskSubscriptions.get(message.jobId) === token) {
                    tasks.get(message.jobId)?.stream.unsubscribe(subscriptionKey(connection, token));
                    connection.taskSubscriptions.delete(message.jobId);
                }
                reply();
            } else throw fail('INVALID_REQUEST');
        } catch (error) {
            reply(undefined, error);
        }
    });
    port.start();
});
void scheduler.initialize().then(
    () => {
        if (stopping) return;
        parent.postMessage({ kind: 'ready', pool: poolId, generation, capacity: scheduler.capacity });
    },
    (error) => {
        if (stopping) return; // shutdown owns cleanup; interrupted startup is not a new process failure
        console.error('[thread:init]', error);
        process.exit(1);
    },
);
