import { test, expect } from 'bun:test';
import { context, type BuildResult, type Plugin } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('build/watch generates all registries and tracks add, mode change, nested events and delete', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-thread-watch-'));
    fs.mkdirSync(path.join(root, 'scripts/electron'), { recursive: true });
    fs.mkdirSync(path.join(root, 'electron/ipc'), { recursive: true });
    fs.mkdirSync(path.join(root, 'service'));
    fs.symlinkSync(path.resolve('node_modules'), path.join(root, 'node_modules'), 'dir');
    for (const name of ['paths.ts', 'ipc-scan.ts', 'ipc-plugin.ts']) {
        fs.copyFileSync(path.join('scripts/electron', name), path.join(root, 'scripts/electron', name));
    }
    fs.copyFileSync('electron/ipc/channel.ts', path.join(root, 'electron/ipc/channel.ts'));
    fs.writeFileSync(path.join(root, 'main.ts'), `import { modules } from './ipc.modules.gen.ts'; console.log(modules);`);
    const { ipcModulesPlugin } = await import(pathToFileURL(path.join(root, 'scripts/electron/ipc-plugin.ts')).href) as { ipcModulesPlugin(): Plugin };
    let notify: (result: BuildResult) => void = () => {};
    const nextBuild = () => new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('watch did not rebuild')), 5000);
        notify = result => {
            clearTimeout(timer);
            if (result.errors.length) reject(new Error(JSON.stringify(result.errors)));
            else resolve();
        };
    });
    const ctx = await context({
        entryPoints: [path.join(root, 'main.ts')], outfile: path.join(root, 'main.cjs'),
        bundle: true, platform: 'node', format: 'cjs', alias: { '~': root }, logLevel: 'silent',
        plugins: [ipcModulesPlugin(), { name: 'observe', setup(b) { b.onEnd(result => notify(result)); } }],
    });
    const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
    try {
        let built = nextBuild(); await ctx.watch(); await built;
        expect(read('ipc.workers.gen.ts')).toContain('loaders');
        built = nextBuild();
        fs.writeFileSync(path.join(root, 'service/task.ipc.ts'), 'export default { run() { return 1 } };');
        await built;
        expect(read('ipc.modules.gen.ts')).toContain('"task": m0');
        built = nextBuild();
        fs.writeFileSync(path.join(root, 'service/task.ipc.ts'), `import { thread } from '~/electron/thread/contract'; export default thread({run() { return 2 }});`);
        await built;
        expect(read('ipc.modules.gen.ts')).not.toContain('import m0');
        expect(read('ipc.routes.gen.ts')).toContain('["task"]');
        expect(read('ipc.workers.gen.ts')).toContain('~/service/task.ipc.ts');
        built = nextBuild();
        fs.mkdirSync(path.join(root, 'service/nested'));
        fs.writeFileSync(path.join(root, 'service/nested/task.events.ts'), `import { defineThreadEvents } from '~/electron/thread/contract'; export default defineThreadEvents<{tick: number}>();`);
        await built;
        expect(read('ipc.routes.gen.ts')).toContain('directGroups: readonly string[] = ["task"]');
        built = nextBuild();
        fs.unlinkSync(path.join(root, 'service/task.ipc.ts'));
        await built;
        expect(read('ipc.routes.gen.ts')).toContain('threadGroups: readonly string[] = []');
    } finally {
        await ctx.dispose();
        fs.rmSync(root, { recursive: true, force: true });
    }
}, 15_000);
