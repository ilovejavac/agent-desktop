import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { availableParallelism } from 'node:os';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { ThreadHost } from '../../electron/thread/host.ts';
import { registerIpcModules } from '../../electron/ipc/register.ts';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
    const host = new ThreadHost(__dirname);
    host.start();
    registerIpcModules();
    const win = new BrowserWindow({ show: false, webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true,
    } });
    host.attach(win.webContents);
    win.webContents.on('console-message', details => console.log('[renderer]', details.message));
    win.webContents.on('preload-error', (_event, _path, error) => console.error('[preload]', error));
    const renderer = fs.readFileSync(path.join(__dirname, 'renderer.js'), 'utf8');
    const call = (expression: string) => win.webContents.executeJavaScript(expression);
    const open = async () => {
        await win.loadFile(path.join(__dirname, 'index.html'));
        console.log('FIXTURE_ENV', await call('JSON.stringify({ secure: isSecureContext, randomUUID: typeof crypto.randomUUID, bridge: typeof window.waliIpc })'));
        await call(renderer);
        await call('fixture.ready()');
    };
    const killUtility = () => {
        const metric = app.getAppMetrics().find(m => m.name === 'wali-thread');
        if (!metric) throw new Error('utility metric missing');
        process.kill(metric.pid, 'SIGKILL');
    };
    try {
        await open();
        const lag = monitorEventLoopDelay({ resolution: 10 });
        lag.enable();
        const load = await call('fixture.load()');
        lag.disable();
        console.log('THREAD_LOAD', JSON.stringify({ ...load, mainLoopMs: { max: lag.max / 1e6, p99: lag.percentile(99) / 1e6 } }));
        console.log('WORKER_CRASH', await call('fixture.workerCrash()'));
        const before = await call('fixture.beginRefresh()');
        await open();
        console.log('REFRESH', JSON.stringify(await call(`fixture.afterRefresh(${before})`)));
        await call('fixture.beginUtilityCrash()');
        await sleep(100);
        killUtility();
        console.log('UTILITY_CRASH', await call('fixture.afterUtilityCrash()'));
        const capacity = Math.min(20, Math.max(1, Math.floor(Math.max(1, availableParallelism() - 1) / 2)));
        console.log('QUEUE_TIMEOUT', JSON.stringify(await call(`fixture.queueTimeout(${capacity})`)));
        killUtility();
        await sleep(500);
        await call('fixture.ready()');
        await call('fixture.beginShutdown()');
        await sleep(100);
        const began = Date.now();
        await host.shutdown();
        const shutdownMs = Date.now() - began;
        if (shutdownMs > 10_500) throw new Error(`shutdown exceeded bound: ${shutdownMs}`);
        console.log('THREAD_ELECTRON_PASS', JSON.stringify({ shutdownMs, packaged: app.isPackaged, electron: process.versions.electron }));
        win.destroy(); app.exit(0);
    } catch (error) { console.error(error); await host.shutdown(); app.exit(1); }
});
