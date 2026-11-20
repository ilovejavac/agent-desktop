import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from './paths.ts';

export function stageThreadRuntime(runtime: string, buildDirectory: string): void {
    const agentSource = path.join(ROOT, '../agent-core');
    const agentPackage = path.join(runtime, 'node_modules/@wali/agent-core');
    fs.mkdirSync(agentPackage, { recursive: true });
    for (const file of ['package.json', 'bun.lock', 'dist']) {
        fs.cpSync(path.join(agentSource, file), path.join(agentPackage, file), { recursive: true });
    }
    execFileSync(process.execPath, ['install', '--production', '--frozen-lockfile', '--linker=hoisted'], {
        cwd: agentPackage,
        stdio: 'inherit',
    });
    for (const file of ['thread-pool.mjs', 'thread-worker.mjs']) {
        fs.copyFileSync(path.join(buildDirectory, file), path.join(runtime, file));
    }
    const bun = path.join(runtime, process.platform === 'win32' ? 'bun.exe' : 'bun');
    fs.copyFileSync(process.execPath, bun);
    if (process.platform !== 'win32') fs.chmodSync(bun, 0o755);
}
