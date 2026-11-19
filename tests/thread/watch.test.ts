import { expect, test } from 'bun:test';
import { type BuildResult, context, type Plugin } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

test('build/watch generates one service registry and tracks add, mode change, nested events and delete', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-thread-watch-'));
    fs.mkdirSync(path.join(root, 'scripts/electron'), { recursive: true });
    fs.mkdirSync(path.join(root, 'electron/ipc'), { recursive: true });
    fs.mkdirSync(path.join(root, 'electron/thread'), { recursive: true });
    fs.copyFileSync('electron/thread/contract.ts', path.join(root, 'electron/thread/contract.ts'));
    fs.mkdirSync(path.join(root, 'service'));
    for (const legacy of ['ipc.modules.gen.ts', 'ipc.routes.gen.ts', 'ipc.workers.gen.ts']) {
        fs.writeFileSync(path.join(root, legacy), '// old generator output');
    }
    fs.symlinkSync(path.resolve('node_modules'), path.join(root, 'node_modules'), 'dir');
    for (const name of ['paths.ts', 'ipc-scan.ts', 'ipc-plugin.ts']) {
        fs.copyFileSync(path.join('scripts/electron', name), path.join(root, 'scripts/electron', name));
    }
    fs.copyFileSync('electron/ipc/channel.ts', path.join(root, 'electron/ipc/channel.ts'));
    fs.writeFileSync(path.join(root, 'main.ts'), `import { modules } from './service.generated.ts?main'; console.log(modules);`);
    const { ipcModulesPlugin } = (await import(pathToFileURL(path.join(root, 'scripts/electron/ipc-plugin.ts')).href)) as {
        ipcModulesPlugin(): Plugin;
    };
    let notify: (result: BuildResult) => void = () => {};
    const nextBuild = () =>
        new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('watch did not rebuild')), 5000);
            notify = (result) => {
                clearTimeout(timer);
                if (result.errors.length) reject(new Error(JSON.stringify(result.errors)));
                else resolve();
            };
        });
    const ctx = await context({
        entryPoints: [path.join(root, 'main.ts')],
        outfile: path.join(root, 'main.cjs'),
        bundle: true,
        platform: 'node',
        format: 'cjs',
        alias: { '~': root },
        logLevel: 'silent',
        plugins: [
            ipcModulesPlugin(),
            {
                name: 'observe',
                setup(b) {
                    b.onEnd((result) => notify(result));
                },
            },
        ],
    });
    const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
    try {
        let built = nextBuild();
        await ctx.watch();
        await built;
        expect(fs.readdirSync(root).filter((name) => /^(ipc\..*\.gen|service\.generated)\.ts$/.test(name))).toEqual([
            'service.generated.ts',
        ]);
        expect(read('service.generated.ts')).toContain('loaders');
        built = nextBuild();
        fs.writeFileSync(path.join(root, 'service/task.worker.ts'), 'export default { run() { return 1 } };');
        await built;
        expect(read('service.generated.ts')).toContain('"task": typeof import');
        expect(read('service.generated.ts')).toContain('threadGroups: readonly string[] = ["task"]');
        built = nextBuild();
        fs.renameSync(path.join(root, 'service/task.worker.ts'), path.join(root, 'service/task.main.ts'));
        fs.writeFileSync(path.join(root, 'service/task.main.ts'), 'export default {run() { return 2 }};');
        await built;
        expect(read('main.cjs')).toContain('return 2');
        expect(read('service.generated.ts')).toContain('threadGroups: readonly string[] = []');
        expect(read('service.generated.ts')).not.toMatch(/import m\d+ from/);
        built = nextBuild();
        fs.renameSync(path.join(root, 'service/task.main.ts'), path.join(root, 'service/task.worker.ts'));
        fs.writeFileSync(path.join(root, 'service/task.worker.ts'), 'export default { run() { return 3 } };');
        await built;
        built = nextBuild();
        fs.mkdirSync(path.join(root, 'service/nested'));
        fs.writeFileSync(path.join(root, 'service/nested/task.events.ts'), 'export type Events = { tick: number };');
        await built;
        expect(read('service.generated.ts')).toContain('directGroups: readonly string[] = ["task"]');
        built = nextBuild();
        fs.writeFileSync(path.join(root, 'service/nested/task.events.ts'), 'export interface Events { tick: { nested: string } }');
        await built; // type-only nested edits must rebuild even though esbuild erases their imports
        expect(read('service.generated.ts')).toContain('~/service/nested/task.events.ts');
        built = nextBuild();
        fs.unlinkSync(path.join(root, 'service/nested/task.events.ts'));
        fs.unlinkSync(path.join(root, 'service/task.worker.ts'));
        await built;
        expect(read('service.generated.ts')).toContain('threadGroups: readonly string[] = []');
    } finally {
        await ctx.dispose();
        fs.rmSync(root, { recursive: true, force: true });
    }
}, 15_000);
