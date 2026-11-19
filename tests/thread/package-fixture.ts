import { build } from 'electron-builder';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(import.meta.dir, '../..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/electron/package.json'), 'utf8')).version;
await build({
    projectDir: path.join(root, '.pi/thread-fixture'),
    dir: true,
    config: {
        appId: 'org.wali.thread-fixture',
        productName: 'wali-thread-fixture',
        electronVersion: version,
        electronDist: path.join(root, 'node_modules/electron/dist'),
        directories: { output: path.join(root, '.pi/thread-packaged') },
        files: ['dist-electron/**/*', 'package.json'],
        asar: true,
        asarUnpack: ['dist-electron/thread-utility.cjs', 'dist-electron/thread-worker.mjs'],
        npmRebuild: false,
        mac: { identity: null },
    },
});
