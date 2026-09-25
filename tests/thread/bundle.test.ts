import { test, expect } from 'bun:test';
import { build } from 'esbuild';
import path from 'node:path';
import vm from 'node:vm';
import { ipcModulesPlugin } from '../../scripts/electron/ipc-plugin.ts';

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

test('build refuses a main dependency that transitively imports thread', async () => {
    await expect(build({
        stdin: { contents: `import service from './tests/thread/fixtures/probe.ipc.ts'; console.log(service);`, resolveDir: process.cwd() },
        outfile: 'main.cjs', write: false, bundle: true, platform: 'node', format: 'cjs',
        alias: { '~': path.resolve('.') }, logLevel: 'silent', plugins: [ipcModulesPlugin()],
    })).rejects.toThrow('thread contract must not enter main');
});
