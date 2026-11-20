import { app, BrowserWindow, utilityProcess } from 'electron';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import fs from 'node:fs';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { ThreadHost } from '../../electron/thread/host.ts';
import { poolFor } from '../../electron/thread/pools.ts';
import { registerIpcModules } from '../../electron/ipc/register.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
    const runtime = app.isPackaged ? path.join(process.resourcesPath, 'thread-runtime') : __dirname;
    const bun = app.isPackaged
        ? path.join(runtime, process.platform === 'win32' ? 'bun.exe' : 'bun')
        : fs.readFileSync(path.join(__dirname, 'bun-executable'), 'utf8');
    if (!app.isPackaged) process.env.WALI_BUN_EXECUTABLE = bun;
    const historyDirectory = fs.mkdtempSync(path.join(app.getPath('temp'), 'wali-fixture-history-'));
    process.env.WALI_JSON_DATA_DIR = historyDirectory;
    process.env.WALI_DATABASE_PATH = path.join(historyDirectory, 'wali.sqlite3');
    const host = new ThreadHost(__dirname, app.isPackaged ? runtime : undefined);
    host.start();
    registerIpcModules();
    const win = new BrowserWindow({
        show: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            sandbox: true,
            contextIsolation: true,
            backgroundThrottling: false,
        },
    });
    host.attach(win.webContents);
    win.webContents.on('console-message', (details) => console.log('[renderer]', details.message));
    win.webContents.on('preload-error', (_event, _path, error) => console.error('[preload]', error));
    const renderer = fs.readFileSync(path.join(__dirname, 'renderer.js'), 'utf8');
    const call = (expression: string) => win.webContents.executeJavaScript(expression);
    const open = async () => {
        await win.loadFile(path.join(__dirname, 'index.html'));
        console.log(
            'FIXTURE_ENV',
            await call('JSON.stringify({ secure: isSecureContext, randomUUID: typeof crypto.randomUUID, bridge: typeof window.waliIpc })'),
        );
        await call(renderer);
        await call('fixture.ready()');
    };
    let diagnosticId = 0;
    const observedPids = new Set<number>();
    const snapshotPools = () =>
        Promise.all(
            [
                ...(
                    host as unknown as {
                        modules: Map<string, { current?: Electron.UtilityProcess }>;
                    }
                ).modules,
            ].map(
                ([group, module]) =>
                    new Promise<{ group: string; bridgePid: number; pid: number; workers: number; active: number; queued: number } | null>((resolve, reject) => {
                        const child = module.current;
                        if (!child) {
                            resolve(null);
                            return;
                        }
                        const request = ++diagnosticId;
                        const received = (data: { kind?: string; request?: number; pid: number; workers: number; active: number; queued: number }) => {
                            if (data.kind !== 'fixture-stats' || data.request !== request) return;
                            clearTimeout(timer);
                            child.off('message', received);
                            observedPids.add(data.pid);
                            resolve({ group, bridgePid: child.pid!, pid: data.pid, workers: data.workers, active: data.active, queued: data.queued });
                        };
                        const timer = setTimeout(() => {
                            child.off('message', received);
                            reject(new Error(`stats timed out: ${group}`));
                        }, 3000);
                        child.on('message', received);
                        child.postMessage({ kind: 'fixture-stats', request });
                    }),
            ),
        ).then((pools) => pools.filter((pool) => pool !== null));
    const killUtility = () => {
        const metric = app.getAppMetrics().find((m) => m.name === 'wali-probe');
        if (!metric) throw new Error('utility metric missing');
        process.kill(metric.pid, 'SIGKILL');
    };
    try {
        const booting = utilityProcess.fork(
            path.join(__dirname.replace(/\.asar([\\/])/, '.asar.unpacked$1'), 'thread-utility.cjs'),
            ['probe', 'startup-shutdown-fixture', bun, runtime],
            { serviceName: 'wali-startup-shutdown' },
        );
        let stopped = false;
        booting.on('message', (message) => {
            if (message?.kind === 'stopped') {
                stopped = true;
                booting.kill();
            }
        });
        const signal = AbortSignal.timeout(3000);
        try {
            await Promise.all([
                once(booting, 'exit', { signal }),
                once(booting, 'spawn', { signal }).then(() => booting.postMessage({ kind: 'shutdown' })),
            ]);
            if (!stopped) throw new Error('shutdown during startup must acknowledge cleanup, not fail initialization');
            console.log('STARTUP_SHUTDOWN_PASS');
        } finally {
            booting.kill();
        }
        await open();
        const initialPools = await snapshotPools();
        if (initialPools.some((pool) => ['chatRuntime', 'highlight'].includes(pool.group))) throw new Error('lazy business pool started early');
        console.log('BUN_BUSINESS', await call('fixture.businessPools()'));
        const expansion = call('fixture.expandShared()');
        const shared = initialPools.find((pool) => pool.group === 'shared')!;
        let expanded: Awaited<ReturnType<typeof snapshotPools>> = [];
        for (let attempt = 0; attempt < 30; attempt++) {
            expanded = await snapshotPools();
            if (expanded.some((pool) => pool.group === 'shared' && pool.workers === 5)) break;
            await sleep(20);
        }
        await expansion;
        if (!expanded.some((pool) => pool.group === 'shared' && pool.workers === 5 && pool.pid === shared.pid && shared.workers === 3))
            throw new Error('shared must expand from 3 to 5 threads in the same Bun process');
        if (expanded.length !== 5 || new Set(expanded.map((pool) => pool.pid)).size !== expanded.length)
            throw new Error(`expected one Bun process per enabled pool: ${JSON.stringify(expanded)}`);
        if (process.platform !== 'win32') {
            for (const pool of expanded) {
                const children = execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }).trim().split('\n')
                    .map((row) => row.trim().split(/\s+/).map(Number))
                    .filter(([, parent]) => parent === pool.bridgePid);
                if (children.length !== 1 || children[0][0] !== pool.pid) throw new Error(`unexpected children for ${pool.group}`);
            }
        }
        console.log('BUN_POOL_TOPOLOGY', JSON.stringify(expanded));
        const chat = expanded.find((pool) => pool.group === 'chatRuntime')!;
        await call('fixture.armChatCrash()');
        process.kill(chat.pid, 'SIGKILL');
        console.log('BUN_CRASH_ISOLATION', await call('fixture.afterChatCrash()'));
        const recovered = await snapshotPools();
        if (!recovered.some((pool) => pool.group === 'chatRuntime' && pool.pid !== chat.pid) ||
            recovered.find((pool) => pool.group === 'shared')?.pid !== shared.pid ||
            recovered.find((pool) => pool.group === 'highlight')?.pid !== expanded.find((pool) => pool.group === 'highlight')?.pid)
            throw new Error('a crashed Bun pool must restart independently');
        const hookStates = await call('fixture.hookStateChanges()');
        const nativeSubscriptions = await call('fixture.nativeDuplicateSubscriptions()');
        console.log('REVIEW_REGRESSIONS', { hookStates, nativeSubscriptions });
        if (!['queued', 'running', 'cancelling', 'cancelled'].every((state) => hookStates.includes(state)))
            throw new Error(`useJob did not render task state changes: ${hookStates}`);
        if (nativeSubscriptions.before !== 2 || nativeSubscriptions.after !== 3)
            throw new Error(`native subscriptions are not independent: ${JSON.stringify(nativeSubscriptions)}`);
        console.log('DELAYED_ACCEPTANCE', await call('fixture.delayedAcceptance()'));
        console.log('OVERSIZED_RESULT', await call('fixture.oversizedResult()'));
        const hook = await call('fixture.hookLifecycle()');
        const wrongIdentity = await call('fixture.hookIdentity()');
        console.log('HOOK_LIFECYCLE', { ...hook, wrongIdentity });
        if (!hook.lateSubscriptionRejected || wrongIdentity !== 0) throw new Error('Hook scope/identity leaked across lifecycle');
        console.log('PAGE_REMOUNT', await call('fixture.pageRemount()'));
        console.log('PENDING_PAGE_UNMOUNT', await call('fixture.pendingPageUnmount()'));
        console.log('DUAL_AUTOMATION', await call('fixture.dualAutomation()'));
        console.log('STATUS_ROW_ISOLATION', await call('fixture.statusRowIsolation()'));
        console.log('LIVE_RECONNECT', await call('fixture.liveReconnect()'));
        console.log('SLOW_CONSUMER', await call('fixture.slowConsumerRecovery()'));
        console.log('RECOVERY_BOUNDARIES', await call('fixture.recoveryBoundaries()'));
        console.log('BINARY_SNAPSHOT', await call('fixture.binarySnapshot()'));
        const snapshotJobId = await call('fixture.beginSnapshotRefresh()');
        await open();
        console.log('SNAPSHOT_REFRESH', await call(`fixture.afterSnapshotRefresh(${JSON.stringify(snapshotJobId)})`));
        const second = new BrowserWindow({
            show: false,
            webPreferences: {
                preload: path.join(__dirname, 'preload.cjs'),
                sandbox: true,
                contextIsolation: true,
            },
        });
        host.attach(second.webContents);
        try {
            await second.loadFile(path.join(__dirname, 'index.html'));
            await second.webContents.executeJavaScript(renderer);
            const binaryId = await call('fixture.beginBinaryReplay()');
            console.log(
                'NATIVE_BINARY_REPLAY',
                await second.webContents.executeJavaScript(`fixture.readBinaryReplay(${JSON.stringify(binaryId)})`),
            );
            const jobId = await call('fixture.startObserved()');
            await second.webContents.executeJavaScript(`fixture.observe(${JSON.stringify(jobId)})`);
            await sleep(150);
            const count = await second.webContents.executeJavaScript('fixture.observationCount()');
            if (count <= 0) throw new Error('second renderer did not receive shared task stream');
            second.destroy();
            console.log('MULTI_RENDERER', { detached: count, remaining: await call('fixture.finishObserved()') });
        } finally {
            if (!second.isDestroyed()) second.destroy();
        }
        const names = app.getAppMetrics().map((metric) => metric.name);
        for (const poolId of ['probe', 'shared', 'stream', 'highlight', 'chatRuntime']) {
            if (!names.includes(`wali-${poolId}`)) throw new Error(`missing pool utility: ${poolId}; ${names}`);
        }
        for (const poolId of ['automation']) {
            if (names.includes(`wali-${poolId}`)) throw new Error(`module forked its own utility: ${poolId}; ${names}`);
        }
        for (const group of ['app', 'shell', 'legacy']) {
            if (names.includes(`wali-${group}`)) throw new Error(`main module forked utility: ${group}`);
        }
        console.log(
            'MODULE_UTILITIES',
            names.filter((name) => name?.startsWith('wali-')),
        );
        const lag = monitorEventLoopDelay({ resolution: 10 });
        lag.enable();
        const loading = call('fixture.load()');
        const pools = [];
        for (let sample = 0; sample < 4; sample++) {
            await sleep(40);
            pools.push(await snapshotPools());
        }
        const load = await loading;
        lag.disable();
        if (!pools.some((snapshot) => snapshot.some((pool) => pool.group === 'probe' && pool.workers === 10 && pool.queued > 0)))
            throw new Error('stress did not exercise the real utility pool and queue');
        if (pools.flat().some((pool) => pool.workers > poolFor(pool.group).maxWorkers || pool.queued > 50))
            throw new Error('pool bounds exceeded');
        console.log('THREAD_LOAD', JSON.stringify({ ...load, pools, mainLoopMs: { max: lag.max / 1e6, p99: lag.percentile(99) / 1e6 } }));
        console.log('WORKER_CRASH', await call('fixture.workerCrash()'));
        const before = await call('fixture.beginRefresh()');
        await open();
        console.log('REFRESH', JSON.stringify(await call(`fixture.afterRefresh(${JSON.stringify(before)})`)));
        await call('fixture.beginUtilityCrash()');
        await sleep(100);
        killUtility();
        console.log('UTILITY_CRASH', await call('fixture.afterUtilityCrash()'));
        const capacity = 10;
        console.log('QUEUE_TIMEOUT', JSON.stringify(await call(`fixture.queueTimeout(${capacity})`)));
        killUtility();
        await sleep(500);
        await call('fixture.ready()');
        await call('fixture.beginShutdown()');
        await sleep(100);
        await snapshotPools();
        const began = Date.now();
        await host.shutdown();
        const shutdownMs = Date.now() - began;
        // 帧机负载高时（Spotlight 索引等），终止 10 个卡在 Atomics.wait 的 worker 会明显变慢。
        // 这里验证的是「收尾有界、不会挂死」，不是毫秒级精度：内部截止时间是 10s。
        if (shutdownMs > 15_000) throw new Error(`shutdown exceeded bound: ${shutdownMs}`);
        for (const pid of observedPids) {
            try {
                process.kill(pid, 0);
                throw new Error(`Bun process ${pid} survived shutdown`);
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
            }
        }
        console.log('THREAD_ELECTRON_PASS', JSON.stringify({ shutdownMs, packaged: app.isPackaged, electron: process.versions.electron }));
        win.destroy();
        fs.rmSync(historyDirectory, { recursive: true, force: true });
        app.exit(0);
    } catch (error) {
        console.error(error);
        await host.shutdown();
        fs.rmSync(historyDirectory, { recursive: true, force: true });
        app.exit(1);
    }
});
