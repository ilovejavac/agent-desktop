import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from './paths.ts';

export function stageThreadRuntime(runtime: string, buildDirectory: string): void {
    for (const file of ['package.json', 'bun.lock']) {
        fs.copyFileSync(path.join(ROOT, file), path.join(runtime, file));
    }
    fs.cpSync(path.join(ROOT, 'patches'), path.join(runtime, 'patches'), { recursive: true });
    execFileSync(process.execPath, ['install', '--production', '--frozen-lockfile', '--linker=hoisted'], {
        cwd: runtime,
        stdio: 'inherit',
    });
    for (const file of ['thread-pool.mjs', 'thread-worker.mjs']) {
        fs.copyFileSync(path.join(buildDirectory, file), path.join(runtime, file));
    }
    const bun = path.join(runtime, process.platform === 'win32' ? 'bun.exe' : 'bun');
    fs.copyFileSync(process.execPath, bun);
    if (process.platform !== 'win32') fs.chmodSync(bun, 0o755);
}
