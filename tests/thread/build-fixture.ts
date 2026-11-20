import { build, type Plugin } from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { renderServiceFile, scanIpc } from '../../scripts/electron/ipc-scan.ts';
import { registerServiceResolver } from '../../scripts/electron/ipc-plugin.ts';
import { electronWorkerBuildOptions } from '../../scripts/electron/shared.ts';

const root = path.resolve(import.meta.dir, '../..');
const out = path.join(root, '.pi/thread-fixture');
const entryOut = path.join(out, 'dist-electron');
const fixtureScan = scanIpc(path.join(import.meta.dir, 'fixtures'));
const legacy = scanIpc();
const scanned = {
    modules: [...legacy.modules, ...fixtureScan.modules],
    events: [...legacy.events, ...fixtureScan.events],
};
const plugin: Plugin = {
    name: 'fixture-only-registry',
    setup(b) {
        registerServiceResolver(b);
        b.onLoad({ filter: /service\.generated\.ts$/ }, (args) => ({
            contents: renderServiceFile(scanned, args.suffix),
            loader: 'ts',
            resolveDir: root,
        }));
    },
};
await build({
    entryPoints: {
        main: path.join(import.meta.dir, 'electron-main.ts'),
        preload: path.join(root, 'electron/preload.ts'),
        'thread-utility': path.join(import.meta.dir, 'utility-entry.ts'),
    },
    outdir: entryOut,
    outExtension: { '.js': '.cjs' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    alias: { '~': root },
    plugins: [plugin],
});
await build({
    ...electronWorkerBuildOptions(false),
    entryPoints: [
        { in: path.join(root, 'electron/thread/worker.ts'), out: 'thread-worker' },
        { in: path.join(import.meta.dir, 'pool-entry.ts'), out: 'thread-pool' },
    ],
    outdir: entryOut,
    plugins: [plugin],
});
await build({
    entryPoints: [path.join(import.meta.dir, 'renderer.ts')],
    outfile: path.join(entryOut, 'renderer.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'fixture',
    alias: { '~': root },
    plugins: [plugin],
    define: { 'import.meta.hot': 'undefined' },
});
fs.writeFileSync(path.join(out, 'service.generated.ts'), renderServiceFile(scanned));
fs.rmSync(path.join(out, 'ipc.modules.gen.ts'), { force: true });
fs.rmSync(path.join(entryOut, 'thread-worker.cjs'), { force: true });
fs.writeFileSync(
    path.join(out, 'tsconfig.json'),
    JSON.stringify({
        extends: '../../tsconfig.json',
        compilerOptions: {
            paths: {
                '~/*': [root + '/*'],
                '@/*': [root + '/src/*'],
                '~/service.generated.ts': [path.join(out, 'service.generated.ts')],
                '~/service.generated.ts?main': [path.join(out, 'service.generated.ts')],
                '~/service.generated.ts?worker': [path.join(out, 'service.generated.ts')],
            },
        },
        include: [
            path.join(root, 'tests/thread/renderer.ts'),
            path.join(root, 'tests/thread/types.ts'),
            path.join(root, 'src/vite-env.d.ts'),
        ],
        references: [],
    }),
);
for (const file of ['main.cjs', 'thread-utility.cjs']) {
    if (fs.readFileSync(path.join(entryOut, file), 'utf8').includes('THREAD_TOP_LEVEL_MUST_BE_WORKER_7ef3'))
        throw new Error(`business leaked into ${file}`);
}
fs.writeFileSync(
    path.join(out, 'package.json'),
    JSON.stringify({ name: 'wali-thread-fixture', version: '1.0.0', main: 'dist-electron/main.cjs' }),
);
fs.writeFileSync(path.join(entryOut, 'index.html'), '<!doctype html><html><body>thread fixture</body></html>');
fs.writeFileSync(path.join(entryOut, 'bun-executable'), process.execPath);
console.log(out);
