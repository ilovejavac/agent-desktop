import { spawn } from 'node:child_process';
import path from 'node:path';
import { decode, encode, type FromPool, type ToPool } from './pool-ipc.ts';

const parent = process.parentPort;
if (!parent) throw new Error('utilityProcess parentPort required');
const [poolId, generation, executable, directory] = process.argv.slice(2);
if (!executable || !path.isAbsolute(executable) || !directory || !path.isAbsolute(directory))
    throw new Error('Bun pool requires absolute runtime paths');

export const poolProcess = spawn(executable, ['--no-install', '--no-env-file', path.join(directory, 'thread-pool.mjs'), poolId, generation], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    serialization: 'json',
    windowsHide: true,
});

interface Connection {
    key: number;
    client: number;
    group: string;
    port: Electron.MessagePortMain;
}
const connections = new Map<number, Connection>();
let sequence = 0;
let ready = false;
let stopping = false;
let shutdownTimer: ReturnType<typeof setTimeout> | undefined;

function post(message: ToPool): void {
    poolProcess.send(message, (error) => {
        if (error && !stopping) poolProcess.kill('SIGKILL');
    });
}

function close(connection: Connection, notifyPool = true): void {
    if (!connections.delete(connection.key)) return;
    if (notifyPool && ready && !stopping) post({ kind: 'close', key: connection.key });
    connection.port.close();
}

poolProcess.on('message', (message: FromPool) => {
    if (message.kind === 'ready') {
        if (stopping) return;
        ready = true;
        parent.postMessage({ kind: 'ready' });
        return;
    }
    const connection = connections.get(message.key);
    if (!connection) return;
    if (message.kind === 'close') close(connection, false);
    else {
        try {
            connection.port.postMessage(decode(message.payload));
        } catch {
            close(connection);
        }
    }
});
poolProcess.on('error', (error) => {
    console.error(`[thread:${poolId}]`, error);
    if (poolProcess.pid === undefined) process.exit(1);
});
poolProcess.once('exit', (code, signal) => {
    clearTimeout(shutdownTimer);
    for (const connection of connections.values()) close(connection, false);
    if (stopping) parent.postMessage({ kind: 'stopped' });
    else {
        console.error(`[thread:${poolId}] Bun pool exited (${code ?? signal})`);
        process.exit(1);
    }
});

parent.on('message', ({ data, ports }) => {
    if (data?.kind === 'shutdown' && !stopping) {
        stopping = true;
        shutdownTimer = setTimeout(() => poolProcess.kill('SIGKILL'), 11_000);
        post({ kind: 'shutdown' });
        return;
    }
    if (data?.kind === 'detach') {
        for (const connection of connections.values()) if (connection.client === data.id) close(connection);
        return;
    }
    if (data?.kind !== 'connect' || !ports[0]) return;
    const port = ports[0];
    if (stopping || !ready) {
        port.close();
        return;
    }
    for (const connection of connections.values()) if (connection.client === data.id && connection.group === data.group) close(connection);
    const key = ++sequence;
    const connection = { key, client: data.id, group: data.group, port };
    connections.set(key, connection);
    post({ kind: 'connect', key, group: data.group });
    port.on('close', () => close(connection));
    port.on('message', ({ data: message }) => {
        if (stopping || !connections.has(key)) return;
        let payload: string;
        try {
            payload = encode(message);
        } catch {
            if (Number.isSafeInteger(message?.id))
                port.postMessage({ kind: 'result', id: message.id, error: { code: 'CLONE_ERROR', message: 'Unsupported pool IPC value' } });
            return;
        }
        post({ kind: 'message', key, payload });
    });
    port.start();
});
