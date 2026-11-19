import { spawn } from 'node:child_process';

const dev = process.argv.includes('--dev');
const executable = dev ? process.execPath : process.argv[2];
if (!executable) throw new Error('pass application executable or --dev');
const child = spawn(executable, dev ? ['scripts/electron/dev.ts'] : ['--remote-debugging-port=19347'], {
    env: { ...process.env, DEV_SERVER_PORT: '19346' },
    stdio: ['ignore', 'pipe', 'pipe'],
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
    let target: { type: string; webSocketDebuggerUrl: string } | undefined;
    for (let i = 0; i < 50; i++) {
        try {
            const targets = await (await fetch('http://localhost:19347/json/list')).json();
            target = targets.find((t: { type: string }) => t.type === 'page');
            if (target) break;
        } catch {
            /* DevTools starting */
        }
        await sleep(200);
    }
    if (!target) throw new Error('no renderer target');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
        ws.onopen = () => resolve();
        ws.onerror = reject;
    });
    let id = 0;
    const rpc = (method: string, params = {}) =>
        new Promise<any>((resolve, reject) => {
            const key = ++id;
            const handler = (event: MessageEvent) => {
                const result = JSON.parse(String(event.data));
                if (result.id !== key) return;
                ws.removeEventListener('message', handler);
                if (result.error) reject(result.error);
                else resolve(result.result);
            };
            ws.addEventListener('message', handler);
            ws.send(JSON.stringify({ id: key, method, params }));
        });
    const evalValue = async (expression: string) => {
        const result = await rpc('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
        return result.result.value;
    };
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
    ws.close();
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
child.stdout.on('data', capture);
child.stderr.on('data', capture);
child.on('exit', (code) => {
    clearTimeout(deadline);
    console.log('APP_SMOKE', JSON.stringify({ dev, finished, code }));
    process.exit(finished ? 0 : 1);
});
