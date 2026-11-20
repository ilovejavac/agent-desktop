import { build } from 'esbuild';
import path from 'node:path';
import { mkdir, readdir, writeFile } from 'node:fs/promises';

const outdir = path.resolve('.pi/chat-stream-fixture');
await mkdir(outdir, { recursive: true });
await build({
    entryPoints: ['tests/chat-stream/renderer.tsx'],
    outfile: path.join(outdir, 'renderer.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'fixture',
    alias: { '@': path.resolve('src'), '~': path.resolve('.') },
    define: { 'import.meta.hot': 'undefined' },
});
await build({
    entryPoints: ['tests/chat-stream/main.ts', 'tests/chat-stream/new-chat-preload.ts'],
    outdir,
    outExtension: { '.js': '.cjs' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
});
const stylesheet = (await readdir('dist/assets')).find((file) => /^index-.*\.css$/.test(file));
if (!stylesheet) throw new Error('Build the renderer before running the chat fixture');
await writeFile(
    path.join(outdir, 'index.html'),
    `<!doctype html><html><head><link rel="stylesheet" href="../../dist/assets/${stylesheet}"></head><body><div id="root" style="height:800px;display:flex;flex-direction:column"></div><script src="renderer.js"></script></body></html>`,
);
