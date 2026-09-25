import { spawn } from 'node:child_process';
const dev = process.argv.includes('--dev');
const executable = dev ? process.execPath : process.argv[2];
if (!executable) throw new Error('pass application executable or --dev');
const child = spawn(executable, dev ? ['scripts/electron/dev.ts'] : ['--remote-debugging-port=19347'], {
    env: { ...process.env, DEV_SERVER_PORT: '19346' }, stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
let finished = false;
let inspecting = false;
const deadline = setTimeout(() => { console.error(output); child.kill(); process.exit(1); }, 30_000);
async function inspect() {
    if (inspecting || !output.includes('[thread] ready') || !output.includes('[ipc] 已注册')) return;
    inspecting = true;
    if (dev) {
        const page = await fetch('http://localhost:19346');
        if (!page.ok) throw new Error('Vite page unavailable');
        finished = true; child.kill('SIGTERM');
        return;
    }
    const targets = await (await fetch('http://localhost:19347/json/list')).json();
    const target = targets.find((t: { type: string }) => t.type === 'page');
    if (!target) throw new Error('no renderer target');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => { ws.onopen = () => resolve(); ws.onerror = reject; });
    let id = 0;
    const rpc = (method: string, params = {}) => new Promise<any>((resolve, reject) => {
        const key = ++id;
        const handler = (event: MessageEvent) => {
            const result = JSON.parse(String(event.data));
            if (result.id !== key) return;
            ws.removeEventListener('message', handler);
            if (result.error) reject(result.error); else resolve(result.result);
        };
        ws.addEventListener('message', handler);
        ws.send(JSON.stringify({ id: key, method, params }));
    });
    const result = await rpc('Runtime.evaluate', {
        expression: `window.waliIpc.invoke('app:ping:ipc')`, awaitPromise: true, returnByValue: true,
    });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result));
    console.log('PACKAGED_IPC', JSON.stringify(result.result.value));
    finished = true;
    // Closing the last window must terminate the app even on macOS.
    await rpc('Page.close');
    ws.close();
}
function capture(data: Buffer) {
    const text = data.toString(); output += text; process.stdout.write(text);
    void inspect().catch(error => { console.error(error); child.kill(); process.exit(1); });
}
child.stdout.on('data', capture); child.stderr.on('data', capture);
child.on('exit', code => {
    clearTimeout(deadline);
    console.log('APP_SMOKE', JSON.stringify({ dev, finished, code }));
    process.exit(finished ? 0 : 1);
});
