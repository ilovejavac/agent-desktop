import { test, expect } from 'bun:test';
import { build } from 'esbuild';
import path from 'node:path';
import vm from 'node:vm';
import { ipcModulesPlugin } from '../../scripts/electron/ipc-plugin.ts';
import { scanIpc } from '../../scripts/electron/ipc-scan.ts';

test('ordinary browser preview does not require a secure-context UUID API', async () => {
    const result = await build({
        entryPoints: ['src/shared/lib/ipc.ts'], write: false, bundle: true,
        platform: 'browser', format: 'iife', globalName: 'client',
        alias: { '~': path.resolve('.') }, define: { 'import.meta.hot': 'undefined' },
    });
    const context = vm.createContext({ window: {}, crypto: {}, console });
    expect(() => vm.runInContext(result.outputFiles[0].text, context)).not.toThrow();
    expect(context.client.isDesktop).toBe(false);
});

test.each(['shared', 'main', 'worker'])('one generated file: %s view contains only its own implementations', async view => {
    const exported = view === 'main' ? 'modules' : view === 'worker' ? 'loaders' : 'threadGroups';
    const suffix = view === 'shared' ? '' : `?${view}`;
    const result = await build({
        stdin: { contents: `import { ${exported} } from '~/service.generated.ts${suffix}'; console.log(${exported});`, resolveDir: process.cwd() },
        write: false, bundle: true, platform: view === 'shared' ? 'browser' : 'node', external: ['electron'],
        alias: { '~': path.resolve('.') }, plugins: [ipcModulesPlugin()],
    });
    const inputs = new Set(Object.keys(result.metafile!.inputs).map(input => path.resolve(input)));
    for (const module of scanIpc().modules) {
        expect(inputs.has(module.file)).toBe(view !== 'shared' && module.mode === (view === 'main' ? 'main' : 'thread'));
    }
});

test('one service import selects the correct emitter without cross-process leakage', async () => {
    const mainBundle = await build({
        stdin: { contents: `import service from './tests/thread/fixtures/legacy.main.ts'; console.log(service);`, resolveDir: process.cwd() },
        outfile: 'main.cjs', write: false, bundle: true, platform: 'node', format: 'cjs', external: ['electron'],
        alias: { '~': path.resolve('.') }, plugins: [ipcModulesPlugin()],
    });
    const workerBundle = await build({
        stdin: { contents: `import service from './service/automation.worker.ts'; console.log(service);`, resolveDir: process.cwd() },
        outfile: 'thread-worker.cjs', write: false, bundle: true, platform: 'node', format: 'cjs', external: ['electron'],
        alias: { '~': path.resolve('.') }, plugins: [ipcModulesPlugin()],
    });
    const inputs = (result: typeof mainBundle) => Object.keys(result.metafile!.inputs).join(' ');
    expect(inputs(mainBundle)).toContain('electron/ipc/events.ts');
    expect(inputs(mainBundle)).not.toContain('electron/thread/events.ts');
    expect(inputs(workerBundle)).toContain('electron/thread/events.ts');
    expect(inputs(workerBundle)).not.toContain('electron/ipc/events.ts');
});

test('build refuses native main business in a worker', async () => {
    await expect(build({
        stdin: { contents: `import service from './service/app.main.ts'; console.log(service);`, resolveDir: process.cwd() },
        outfile: 'thread-worker.cjs', write: false, bundle: true, platform: 'node', format: 'cjs', external: ['electron'],
        alias: { '~': path.resolve('.') }, logLevel: 'silent', plugins: [ipcModulesPlugin()],
    })).rejects.toThrow('main business implementation must not enter worker');
});

test.each(['main', 'preload', 'thread-utility'])('build refuses worker business in %s', async entry => {
    await expect(build({
        stdin: { contents: `import service from './service/automation.worker.ts'; console.log(service);`, resolveDir: process.cwd() },
        outfile: `${entry}.cjs`, write: false, bundle: true, platform: 'node', format: 'cjs',
        alias: { '~': path.resolve('.') }, logLevel: 'silent', plugins: [ipcModulesPlugin()],
    })).rejects.toThrow('worker business implementation must not enter');
});
