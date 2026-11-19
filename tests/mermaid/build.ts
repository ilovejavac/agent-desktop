import { build } from 'esbuild';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const outdir = path.resolve('.pi/mermaid-fixture');
await mkdir(outdir, { recursive: true });
await build({
    entryPoints: ['tests/mermaid/renderer.tsx'], outfile: path.join(outdir, 'renderer.js'),
    bundle: true, platform: 'browser', format: 'iife', globalName: 'fixture',
    alias: { '@': path.resolve('src'), '~': path.resolve('.') },
    define: { 'import.meta.hot': 'undefined' },
});
await build({
    entryPoints: ['tests/mermaid/main.ts'], outfile: path.join(outdir, 'main.cjs'),
    bundle: true, platform: 'node', format: 'cjs', external: ['electron'],
});
const stylesheet = (await readdir('dist/assets')).find(file => /^index-.*\.css$/.test(file));
await writeFile(path.join(outdir, 'index.html'), `<!doctype html><html><head><link rel="stylesheet" href="../../dist/assets/${stylesheet}"></head><body><div id="root" style="width:700px;padding:24px"></div><script src="renderer.js"></script></body></html>`);
