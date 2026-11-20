import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';

const dev = process.argv.includes('--dev');
const executable = dev ? process.execPath : process.argv[2];
if (!executable) throw new Error('pass application executable or --dev');
const profile = dev ? undefined : fs.mkdtempSync(path.join(os.tmpdir(), 'wali-app-smoke-'));
const child = spawn(executable, dev ? ['scripts/electron/dev.ts'] : ['--remote-debugging-pipe', `--user-data-dir=${profile}`], {
    env: { ...process.env, DEV_SERVER_PORT: '19346' },
    stdio: ['ignore', 'pipe', 'pipe', ...(dev ? [] : ['pipe', 'pipe'] as const)],
});
let output = '';
let finished = false;
let inspecting = false;
const deadline = setTimeout(() => {
    console.error(output);
    child.kill();
    process.exit(1);
}, 45_000);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const observedPools: number[] = [];
let id = 0;
let sessionId: string | undefined;
const pending = new Map<number, { resolve(value: any): void; reject(error: unknown): void }>();
if (!dev) {
    const output = child.stdio[4] as Readable;
    let buffered = '';
    output.setEncoding('utf8').on('data', (text) => {
        buffered += text;
        let boundary: number;
        while ((boundary = buffered.indexOf('\0')) >= 0) {
            const message = JSON.parse(buffered.slice(0, boundary));
            buffered = buffered.slice(boundary + 1);
            const request = pending.get(message.id);
            if (!request) continue;
            pending.delete(message.id);
            if (message.error) request.reject(message.error);
            else request.resolve(message.result);
        }
    });
}
function rpc(method: string, params = {}, session = sessionId): Promise<any> {
    return new Promise((resolve, reject) => {
        const key = ++id;
        pending.set(key, { resolve, reject });
        (child.stdio[3] as Writable).write(`${JSON.stringify({ id: key, method, params, sessionId: session })}\0`);
    });
}
async function inspect() {
    if (inspecting || !output.includes('[ipc] 已注册')) return;
    inspecting = true;
    if (dev) {
        for (let i = 0; i < 30; i++) {
            try {
                if ((await fetch('http://localhost:19346')).ok) {
                    finished = true;
                    child.kill('SIGTERM');
                    return;
                }
            } catch {
                /* dev server starting */
            }
            await sleep(200);
        }
        throw new Error('Vite page unavailable');
    }
    let target: { type: string; targetId: string } | undefined;
    for (let i = 0; i < 50; i++) {
        const { targetInfos } = await rpc('Target.getTargets');
        target = targetInfos.find((info: { type: string }) => info.type === 'page');
        if (target) break;
        await sleep(200);
    }
    if (!target) throw new Error('no renderer target');
    ({ sessionId } = await rpc('Target.attachToTarget', { targetId: target.targetId, flatten: true }));
    const evalValue = async (expression: string) => {
        const result = await rpc('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
        return result.result.value;
    };
    for (let attempt = 0; attempt < 50 && !await evalValue('Boolean(window.waliIpc)'); attempt++) await sleep(100);
    const ping = await evalValue(`window.waliIpc.invoke('app:ping:ipc')`);
    if (ping !== 'pong') throw new Error(`main IPC: ${ping}`);
    // Probe the actual transfer channel and task lifecycle without importing renderer internals into main.
    const task = await evalValue(`new Promise((resolve, reject) => {
        const nonce = 'smoke-' + Math.random();
        const timeout = setTimeout(() => reject(Error('port timeout')), 15000);
        window.addEventListener('message', function portReady(e) {
            if (e.source !== window || e.data?.type !== 'wali:thread-port' || e.data?.nonce !== nonce) return;
            window.removeEventListener('message', portReady);
            const port = e.ports[0]; let jobId;
            port.onmessage = ({data}) => {
                if (data.kind === 'result' && data.id === 1 && data.error) {
                    clearTimeout(timeout); reject(Error(data.error.message));
                }
                if (data.kind === 'task-accepted' && data.id === 1) {
                    jobId = data.jobId;
                    port.postMessage({kind:'activate', jobId});
                }
                if (data.kind === 'task-end' && data.jobId === jobId) {
                    clearTimeout(timeout); port.close(); resolve({jobId, state: data.state, value: data.value});
                }
            };
            port.start();
            port.postMessage({kind:'call', id:1, group:'automation', method:'produce', args:['smoke', 1]});
        });
        window.waliIpc.requestThreadPort('automation', nonce);
    })`);
    if (task.state !== 'succeeded' || task.value !== 1 || !task.jobId?.startsWith('wali-job/automation/'))
        throw new Error(JSON.stringify(task));
    console.log('PACKAGED_TASK', JSON.stringify(task));
    const business = await evalValue(`(async () => {
        const connect = (group) => new Promise((resolve) => {
            const nonce = 'smoke-' + Math.random();
            const ready = (event) => {
                if (event.source !== window || event.data?.type !== 'wali:thread-port' || event.data.nonce !== nonce) return;
                window.removeEventListener('message', ready);
                const port = event.ports[0]; port.start(); resolve(port);
            };
            window.addEventListener('message', ready);
            window.waliIpc.requestThreadPort(group, nonce);
        });
        const [highlight, chat] = await Promise.all([connect('highlight'), connect('chatRuntime')]);
        const call = (port, group, id, method, args) => new Promise((resolve, reject) => {
            const receive = ({ data }) => {
                if (data.kind !== 'result' || data.id !== id) return;
                port.removeEventListener('message', receive);
                if (data.error) reject(new Error(data.error.message));
                else resolve(data.value);
            };
            port.addEventListener('message', receive);
            port.postMessage({ kind: 'call', group, id, method, args });
        });
        try {
            const highlightResult = await call(highlight, 'highlight', 1, 'tokens', ['let x = 42', 'ts']);
            const chatValidation = await call(chat, 'chatRuntime', 1, 'send', ['smoke', ' ']).then(() => '', (error) => error.message);
            return { colors: highlightResult?.palette.length, chatValidation };
        } finally {
            highlight.close(); chat.close();
        }
    })()`);
    if (business.chatValidation !== 'INVALID_PROMPT' || business.colors < 2)
        throw new Error(JSON.stringify(business));
    console.log('PACKAGED_BUSINESS', JSON.stringify(business));
    if (process.platform === 'darwin') {
        const listing = spawnSync('/bin/ps', ['-ww', '-axo', 'pid=,ppid=,command='], { encoding: 'utf8' });
        if (listing.status !== 0) throw new Error('Could not inspect app descendants');
        const processes = listing.stdout.trim().split('\n').map((line) => {
            const [, pid, parent, command] = line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/)!;
            return { pid: Number(pid), parent: Number(parent), command };
        });
        const descendants = [child.pid!];
        for (const parent of descendants) {
            descendants.push(...processes.filter((proc) => proc.parent === parent).map((proc) => proc.pid));
        }
        const pools = processes.filter((proc) => descendants.includes(proc.pid) && /thread-runtime[/\\]thread-pool\.mjs/.test(proc.command));
        if (pools.length !== 3 || !['shared', 'chatRuntime', 'highlight'].every((pool) => pools.filter((proc) => proc.command.includes(` ${pool} `)).length === 1))
            throw new Error(`Unexpected packaged pool topology: ${JSON.stringify(pools)}`);
        observedPools.push(...pools.map((proc) => proc.pid));
        const sockets = spawnSync('/usr/sbin/lsof', ['-nP', '-a', '-p', descendants.join(','), '-iTCP', '-sTCP:LISTEN'], { encoding: 'utf8' });
        if (sockets.error || sockets.stdout.trim() || sockets.stderr.trim() || sockets.status !== 1)
            throw new Error(`Unexpected listener check result: ${sockets.stdout}${sockets.stderr}`);
        console.log('PACKAGED_POOL_PROCESSES', JSON.stringify({ pids: observedPools, tcpListeners: 0 }));
    }
    // A renderer refresh destroys the Port and local handles. Desktop shortcuts and
    // renderer-initiated reload must preserve this in-memory marker; browser preview is unaffected.
    const marker = await evalValue(`window.__waliReloadMarker = Math.random().toString(36)`);
    const assertNoReload = async (trigger: string) => {
        await sleep(300);
        const actual = await evalValue(`window.__waliReloadMarker`);
        if (actual !== marker) throw new Error(`${trigger} reloaded the desktop renderer`);
    };
    for (const [key, code, modifiers] of [
        ['r', 'KeyR', 4],
        ['R', 'KeyR', 12],
        ['r', 'KeyR', 2],
        ['F5', 'F5', 0],
    ] as const) {
        await rpc('Input.dispatchKeyEvent', {
            type: 'keyDown',
            key,
            code,
            modifiers,
            windowsVirtualKeyCode: code === 'F5' ? 116 : 82,
            nativeVirtualKeyCode: code === 'F5' ? 116 : 82,
        });
        await rpc('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key,
            code,
            modifiers,
            windowsVirtualKeyCode: code === 'F5' ? 116 : 82,
            nativeVirtualKeyCode: code === 'F5' ? 116 : 82,
        });
        await assertNoReload(`${key}/${modifiers}`);
    }
    await evalValue(`setTimeout(() => window.location.reload(), 0); 'scheduled'`);
    await assertNoReload('location.reload()');
    console.log('DESKTOP_RELOAD_BLOCKED', true);
    finished = true;
    // App-owned tasks must survive window closure. This is only a point-in-time lifecycle check.
    await rpc('Page.close');
    await sleep(300);
    if (child.exitCode !== null) throw new Error('closing window exited application');
    child.kill('SIGTERM');
}
function capture(data: Buffer) {
    const text = data.toString();
    output += text;
    process.stdout.write(text);
    void inspect().catch((error) => {
        console.error(error);
        child.kill();
        process.exit(1);
    });
}
child.stdout!.on('data', capture);
child.stderr!.on('data', capture);
child.on('exit', (code) => {
    clearTimeout(deadline);
    if (profile) fs.rmSync(profile, { recursive: true, force: true });
    for (const pid of observedPools) {
        try {
            process.kill(pid, 0);
            finished = false;
            console.error(`Bun pool survived app exit: ${pid}`);
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
        }
    }
    console.log('APP_SMOKE', JSON.stringify({ dev, finished, code }));
    process.exit(finished ? 0 : 1);
});
