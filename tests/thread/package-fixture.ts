import { build } from 'electron-builder';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { stageThreadRuntime } from '../../scripts/electron/thread-runtime.ts';

const root = path.resolve(import.meta.dir, '../..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/electron/package.json'), 'utf8')).version;
const projectDir = path.join(root, '.pi/thread-fixture');
const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-thread-fixture-'));
try {
    stageThreadRuntime(runtime, path.join(projectDir, 'dist-electron'));
    await build({
        projectDir,
        dir: true,
        config: {
            appId: 'org.wali.thread-fixture',
            productName: 'wali-thread-fixture',
            electronVersion: version,
            electronDist: path.join(root, 'node_modules/electron/dist'),
            directories: { output: path.join(root, '.pi/thread-packaged') },
            files: ['dist-electron/**/*', '!dist-electron/*.mjs', '!dist-electron/bun-executable', 'package.json'],
            asar: true,
            asarUnpack: ['dist-electron/thread-utility.cjs'],
            extraResources: [
                { from: runtime, to: 'thread-runtime' },
                { from: path.join(runtime, 'node_modules'), to: 'thread-runtime/node_modules' },
            ],
            npmRebuild: false,
            mac: { identity: null },
        },
    });
} finally {
    fs.rmSync(runtime, { recursive: true, force: true });
}
