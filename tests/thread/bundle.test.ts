import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { ipcModulesPlugin } from '../../scripts/electron/ipc-plugin.ts';
import { scanIpc } from '../../scripts/electron/ipc-scan.ts';
import { electronWorkerBuildOptions } from '../../scripts/electron/shared.ts';

test('ordinary browser preview does not require a secure-context UUID API', async () => {
    const result = await build({
        entryPoints: ['src/shared/lib/ipc.ts'],
        write: false,
        bundle: true,
        platform: 'browser',
        format: 'iife',
        globalName: 'client',
        alias: { '~': path.resolve('.') },
        define: { 'import.meta.hot': 'undefined' },
    });
    const context = vm.createContext({ window: {}, crypto: {}, console });
    expect(() => vm.runInContext(result.outputFiles[0].text, context)).not.toThrow();
    expect(context.client.isDesktop).toBe(false);
});

test('renderer agent code does not bundle Shiki', async () => {
    const result = await build({
        entryPoints: ['src/shared/ui/agents/agent-code.tsx'],
        write: false,
        bundle: true,
        platform: 'browser',
        format: 'esm',
        metafile: true,
        alias: { '@': path.resolve('src'), '~': path.resolve('.') },
        define: { 'import.meta.hot': 'undefined' },
    });
    const inputs = Object.keys(result.metafile!.inputs);
    expect(inputs.filter((input) => /(?:^|[/\\])(?:shiki|@shikijs)[/\\]/.test(input))).toEqual([]);
    expect(result.outputFiles[0].text).not.toMatch(/createHighlighter|from ["']shiki["']/);
});

test('built chat runtime loads the agent SDK and exposes a plain send handler', async () => {
    const result = await build({
        ...electronWorkerBuildOptions(false),
        write: false,
    });
    const workerOutput = result.outputFiles?.find((file) => file.path.endsWith('.mjs'));
    expect(workerOutput).toBeDefined();

    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-chat-worker-'));
    const filename = path.join(directory, 'thread-worker.mjs');
    fs.writeFileSync(filename, workerOutput!.contents);
    const node = Bun.which('node');
    expect(node).toBeString();

    try {
        const child = Bun.spawnSync({
            cmd: [
                node!,
                '-e',
                `
                    const { Worker } = require('node:worker_threads');
                    const worker = new Worker(process.env.WALI_WORKER_PATH, {
                        workerData: { group: 'chatRuntime' },
                        execArgv: [],
                    });
                    const timer = setTimeout(async () => {
                        console.error('worker ready timeout');
                        await worker.terminate();
                        process.exit(2);
                    }, 5000);
                    worker.on('message', async (message) => {
                        if (message.kind === 'ready' && !message.tasks.length) {
                            worker.postMessage({ kind: 'call', id: 1, method: 'send', args: ['session-1', ' '] });
                            return;
                        }
                        clearTimeout(timer);
                        console.log(JSON.stringify(message));
                        await worker.terminate();
                        process.exit(0);
                    });
                    worker.once('error', (error) => {
                        clearTimeout(timer);
                        console.error(error.stack || error);
                        process.exit(1);
                    });
                `,
            ],
            env: { ...process.env, WALI_WORKER_PATH: filename },
            stdout: 'pipe',
            stderr: 'pipe',
        });
        if (child.exitCode !== 0) {
            throw new Error(child.stderr.toString() || `node worker exited ${child.exitCode}`);
        }
        expect(JSON.parse(child.stdout.toString().trim())).toMatchObject({
            kind: 'result', id: 1, error: { message: 'INVALID_PROMPT' },
        });
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('chat view delegates HTTP and SSE to the Electron service', async () => {
    const result = await build({
        entryPoints: ['src/shared/ui/chat/chat-view.tsx'],
        write: false,
        bundle: true,
        platform: 'browser',
        format: 'esm',
        metafile: true,
        alias: { '@': path.resolve('src'), '~': path.resolve('.') },
        define: { 'import.meta.hot': 'undefined' },
    });
    expect(Object.keys(result.metafile!.inputs).filter((input) => /sse-source|service\/chat\/.*\.(?:worker|sse)\.ts/.test(input))).toEqual(
        [],
    );
    expect(result.outputFiles[0].text).not.toContain('http://localhost:3000/api/chat/');
});

test.each(['shared', 'main', 'worker'])('one generated file: %s view contains only its own implementations', async (view) => {
    const exported = view === 'main' ? 'modules' : view === 'worker' ? 'loaders' : 'threadGroups';
    const suffix = view === 'shared' ? '' : `?${view}`;
    const result = await build({
        stdin: {
            contents: `import { ${exported} } from '~/service.generated.ts${suffix}'; console.log(${exported});`,
            resolveDir: process.cwd(),
        },
        write: false,
        bundle: true,
        platform: view === 'shared' ? 'browser' : 'node',
        external: ['electron'],
        alias: { '~': path.resolve('.') },
        plugins: [ipcModulesPlugin()],
    });
    const inputs = new Set(Object.keys(result.metafile!.inputs).map((input) => path.resolve(input)));
    for (const module of scanIpc().modules) {
        expect(inputs.has(module.file)).toBe(view !== 'shared' && module.mode === (view === 'main' ? 'main' : 'thread'));
    }
});

test('one service import selects the correct emitter without cross-process leakage', async () => {
    const mainBundle = await build({
        stdin: {
            contents: `import service from './tests/thread/fixtures/legacy.main.ts'; console.log(service);`,
            resolveDir: process.cwd(),
        },
        outfile: 'main.cjs',
        write: false,
        bundle: true,
        platform: 'node',
        format: 'cjs',
        external: ['electron'],
        alias: { '~': path.resolve('.') },
        plugins: [ipcModulesPlugin()],
    });
    const workerBundle = await build({
        stdin: { contents: `import service from './service/automation.worker.ts'; console.log(service);`, resolveDir: process.cwd() },
        outfile: 'thread-worker.cjs',
        write: false,
        bundle: true,
        platform: 'node',
        format: 'cjs',
        external: ['electron'],
        alias: { '~': path.resolve('.') },
        plugins: [ipcModulesPlugin()],
    });
    const inputs = (result: typeof mainBundle) => Object.keys(result.metafile!.inputs).join(' ');
    expect(inputs(mainBundle)).toContain('electron/ipc/events.ts');
    expect(inputs(mainBundle)).not.toContain('electron/thread/events.ts');
    expect(inputs(workerBundle)).toContain('electron/thread/events.ts');
    expect(inputs(workerBundle)).not.toContain('electron/ipc/events.ts');
});

test('build refuses native main business in a worker', async () => {
    await expect(
        build({
            stdin: { contents: `import service from './service/app.main.ts'; console.log(service);`, resolveDir: process.cwd() },
            outfile: 'thread-worker.cjs',
            write: false,
            bundle: true,
            platform: 'node',
            format: 'cjs',
            external: ['electron'],
            alias: { '~': path.resolve('.') },
            logLevel: 'silent',
            plugins: [ipcModulesPlugin()],
        }),
    ).rejects.toThrow('main business implementation must not enter worker');
});

test.each(['main', 'preload', 'thread-utility'])('build refuses worker business in %s', async (entry) => {
    await expect(
        build({
            stdin: { contents: `import service from './service/automation.worker.ts'; console.log(service);`, resolveDir: process.cwd() },
            outfile: `${entry}.cjs`,
            write: false,
            bundle: true,
            platform: 'node',
            format: 'cjs',
            alias: { '~': path.resolve('.') },
            logLevel: 'silent',
            plugins: [ipcModulesPlugin()],
        }),
    ).rejects.toThrow('worker business implementation must not enter');
});
