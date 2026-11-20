import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import electronPath from 'electron';
import { type BuildResult, context as esbuildContext, type Plugin } from 'esbuild';

import { DEV_SERVER_PORT, DEV_SERVER_URL, electronBuildOptions, electronWorkerBuildOptions, ROOT } from './shared.ts';

/**
 * 桌面端开发：esbuild(watch) 打包 main + preload → 起 vite dev server → 起 electron。
 *
 *   - 改渲染层（src/**）：vite HMR，electron 不重启
 *   - 改 electron/main.ts、electron/preload.ts：esbuild 重新打包并重启 electron
 *   - 只想调前端、不想要窗口：直接用 `bun run dev`（纯 vite）
 *   - 默认端口被占：`DEV_SERVER_PORT=1600 bun run dev:electron`
 */

// SAFETY: 在 node/bun 里 `electron` 包导出的是可执行文件路径（字符串）；
// 它自带的类型是 Electron API 命名空间（那是给主进程内使用的），两者的声明冲突只能这样桥接。
const electronBinary = electronPath as unknown as string;
const viteEntry = path.join(ROOT, 'node_modules/vite/bin/vite.js');

let viteProcess: ChildProcess | null = null;
let electronProcess: ChildProcess | null = null;
const buildContexts: Awaited<ReturnType<typeof esbuildContext>>[] = [];
/** electron 是否已经由 main() 拉起过；拉起之前任何 onEnd 都不该去启动/重启它 */
let launched = false;
let stopping = false;
let restartTimer: ReturnType<typeof setTimeout> | undefined;

const log = (message: string) => console.log(`[electron:dev] ${message}`);

// esbuild 的 onEnd 可能晚于 ctx.watch() 的 resolve 才跑到，所以首次构建要单独等一手
let resolveFirstBuild: (results: BuildResult[]) => void = () => {};
const firstBuild = new Promise<BuildResult[]>((resolve) => {
    resolveFirstBuild = resolve;
});
const firstBuildResults: BuildResult[] = [];
let firstBuildSettled = false;

function watchPlugin(): Plugin {
    return {
        name: 'wali-electron-dev-watch',
        setup(build) {
            build.onEnd((result) => {
                if (!firstBuildSettled) {
                    firstBuildResults.push(result);
                    if (firstBuildResults.length === 2) {
                        firstBuildSettled = true;
                        resolveFirstBuild([...firstBuildResults]);
                    }
                    return;
                }
                // electron 还没启动（首次构建失败后用户改代码会走到这），交给 main 的流程判断
                if (!launched) return;
                if (result.errors.length > 0) {
                    // 保留上一次的产物，让窗口继续跑，等修好再重启
                    log('构建失败，沿用上一次产物');
                    return;
                }
                if (restartTimer) return;
                restartTimer = setTimeout(() => {
                    restartTimer = undefined;
                    restartElectron();
                }, 50);
            });
        },
    };
}

function startVite(): void {
    log(`启动 vite dev server（${DEV_SERVER_URL}）`);
    // 用当前运行时（bun / node）跑 vite 的入口，避免依赖 .bin 壳脚本的平台差异
    viteProcess = spawn(process.execPath, [viteEntry, '--port', String(DEV_SERVER_PORT)], {
        cwd: ROOT,
        stdio: 'inherit',
    });

    viteProcess.on('exit', (code) => {
        viteProcess = null;
        if (stopping) return;
        log(`vite 退出（code=${code}），一并关闭 electron`);
        void shutdown(code ?? 0);
    });
}

/** 轮询直到 dev server 可访问，避免 electron 先于 vite 起来导致白屏/报错页 */
async function waitForDevServer(url: string, timeoutMs = 60_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        if (stopping) return;
        try {
            await fetch(url, { method: 'GET' });
            return;
        } catch {
            // 还没起来，继续等
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
    }

    throw new Error(`等待 ${url} 超时，请检查 vite 是否已启动（端口 ${DEV_SERVER_PORT} 是否被占用）`);
}

function startElectron(): void {
    if (stopping) return;

    log('启动 electron');
    launched = true;
    const child = spawn(electronBinary, ['.'], {
        cwd: ROOT,
        stdio: 'inherit',
        env: {
            ...process.env,
            VITE_DEV_SERVER_URL: DEV_SERVER_URL,
            WALI_BUN_EXECUTABLE: process.execPath,
            // 主进程 console.log 透到终端（不加的话只有渲染层日志可见）
            ELECTRON_ENABLE_LOGGING: '1',
        },
    });

    electronProcess = child;

    child.on('exit', (code) => {
        // 按身份判断：被 restartElectron 换掉的那个旧进程退出时要忽略。
        // （只靠 electronProcess = null 拦不住这个回调 —— 它早就注册在旧进程上了，
        //   不判断身份就会把「重建导致的退出」误判成用户关窗，整个 dev 一起退。）
        if (electronProcess !== child) return;
        electronProcess = null;
        if (stopping) return;
        log(`electron 退出（code=${code}），一并关闭 dev server`);
        void shutdown(code ?? 0);
    });
}

function restartElectron(): void {
    if (stopping) return;
    if (!electronProcess) {
        startElectron();
        return;
    }

    log('主进程 / preload 变更，重启 electron');
    const dying = electronProcess;
    // 摘掉引用 + 等它真的退出再起新的：新进程要抢 requestSingleInstanceLock，
    // 旧进程还活着的话新实例会直接 app.quit()。
    // 旧进程的 exit 回调因为上面那个身份判断会静默返回，不会误关 dev。
    electronProcess = null;
    dying.once('exit', () => startElectron());
    dying.kill();
}

async function shutdown(code: number): Promise<void> {
    if (stopping) return;
    stopping = true;

    electronProcess?.kill();
    viteProcess?.kill();
    if (restartTimer) clearTimeout(restartTimer);
    for (const context of buildContexts) void context.dispose();
    process.exit(code);
}

async function main(): Promise<void> {
    log('打包 electron main / preload …');
    fs.rmSync(path.join(ROOT, 'dist-electron/thread-worker.cjs'), { force: true });

    // watch 插件必须通过第二个参数传：直接覆盖 plugins 会挤掉 ipc 扫描插件
    const [context, workerContext] = await Promise.all([
        esbuildContext(electronBuildOptions(false, [watchPlugin()])),
        esbuildContext(electronWorkerBuildOptions(false, [watchPlugin()])),
    ]);
    buildContexts.push(context, workerContext);

    await Promise.all([context.watch(), workerContext.watch()]);

    const first = await firstBuild;
    if (first.some((result) => result.errors.length > 0)) {
        throw new Error('首次构建失败，先修上面的 esbuild 报错再启动');
    }

    startVite();
    await waitForDevServer(DEV_SERVER_URL);
    startElectron();
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => void shutdown(0));
}

// 兜底：父进程意外退出时别留下孤儿 electron / vite
process.on('exit', () => {
    electronProcess?.kill();
    viteProcess?.kill();
});

main().catch((error: unknown) => {
    console.error('[electron:dev] 启动失败:', error);
    void shutdown(1);
});
