import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { threadGroups, directGroups } from '~/ipc.routes.gen.ts';
import { EVENT_CHANNEL_PATTERN } from '~/electron/ipc/channel.ts';
import { Scheduler } from './pool.ts';

const parent = process.parentPort;
if (!parent) throw new Error('utilityProcess parentPort required');
interface Connection { port: Electron.MessagePortMain; subscriptions: Set<string>; ids: Set<number> }
const connections = new Map<number, Connection>();
let stopping = false;
const scheduler = new Scheduler(threadGroups,
    group => new Worker(path.join(__dirname, 'thread-worker.cjs'), { workerData: { group } }),
    message => {
        if (!validEvent(message.channel)) return;
        for (const connection of connections.values()) if (connection.subscriptions.has(message.channel)) {
            send(connection, { kind: 'event', ...message });
        }
    });
function validEvent(channel: unknown): channel is string {
    return typeof channel === 'string' && EVENT_CHANNEL_PATTERN.test(channel) && directGroups.includes(channel.split(':')[0]);
}
function send(connection: Connection, message: unknown): void {
    try { connection.port.postMessage(message); } catch { connection.port.close(); }
}
function detach(id: number): void {
    const previous = connections.get(id);
    if (previous) { connections.delete(id); previous.subscriptions.clear(); previous.port.close(); }
}
parent.on('message', ({ data, ports }) => {
    if (data?.kind === 'shutdown') {
        stopping = true;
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
    const connection: Connection = { port, subscriptions: new Set(), ids: new Set() };
    connections.set(data.id, connection);
    port.on('close', () => {
        if (connections.get(data.id) === connection) connections.delete(data.id);
        connection.subscriptions.clear();
    });
    port.on('message', ({ data: message }) => {
        if (!message || stopping) return;
        if (message.kind === 'subscribe' || message.kind === 'unsubscribe') {
            if (validEvent(message.channel)) {
                if (message.kind === 'subscribe') connection.subscriptions.add(message.channel);
                else connection.subscriptions.delete(message.channel);
            }
            return;
        }
        if (message.kind !== 'call' || !Number.isSafeInteger(message.id) || message.id < 1 ||
            typeof message.group !== 'string' || typeof message.method !== 'string' || !Array.isArray(message.args)) return;
        if (connection.ids.has(message.id)) { port.close(); return; }
        connection.ids.add(message.id);
        const reply = (result: { value: unknown } | { error: { code: string; message: string } }) => {
            connection.ids.delete(message.id);
            if (connections.get(data.id) === connection) send(connection, { kind: 'result', id: message.id, ...result });
        };
        void scheduler.call(message.group, message.method, message.args).then(
            value => reply({ value }),
            error => reply({ error: { code: error.code ?? 'THREAD_ERROR', message: String(error.message ?? error) } }),
        );
    });
    port.start();
});
parent.postMessage({ kind: 'ready', capacity: scheduler.capacity, electron: process.versions.electron, node: process.versions.node });
