import { test, expect } from 'bun:test';
import { build } from 'esbuild';
import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Scheduler } from '../../electron/thread/pool.ts';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
test('real automation: start on w1, cancel on w2, observe stream stop', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-cancel-'));
    const entry = path.join(directory, 'worker.cjs');
    await build({ stdin: { resolveDir: process.cwd(), contents: `
        import { parentPort, threadId } from 'node:worker_threads';
        import automation from './service/automation.ipc.ts';
        parentPort.on('message', async message => {
            if (message.kind && message.kind !== 'call') return;
            const {id, method, args} = message;
            try {
                const value = method === 'warm' ? await new Promise(r => setTimeout(r, args[0])) : await automation[method](...args);
                parentPort.postMessage({kind:'result', id, value:{threadId, value}});
            } catch (e) { parentPort.postMessage({kind:'result', id, error:{code:'HANDLER_ERROR', message:String(e)}}); }
        });
    ` }, outfile: entry, bundle: true, format: 'cjs', platform: 'node', alias: { '~': process.cwd() }, logLevel: 'silent' });
    let ticks = 0;
    const scheduler = new Scheduler(['automation'], () => new Worker(entry), event => {
        if (event.channel === 'automation:item:events') ticks++;
    }, { cpuBudget: 2, queueWaitMs: 1000, shutdownMs: 100 });
    try {
        await Promise.all([scheduler.call('automation', 'warm', [30]), scheduler.call('automation', 'warm', [30])]);
        const started = await scheduler.call('automation', 'produce', ['cross-worker', 'test', 100]) as {threadId: number; value: string};
        await sleep(60);
        expect(ticks).toBeGreaterThan(0);
        const cancelled = await scheduler.call('automation', 'cancel', ['cross-worker']) as {threadId: number; value: boolean};
        expect(cancelled.threadId).not.toBe(started.threadId);
        expect(cancelled.value).toBe(true);
        await sleep(90); // allow already-in-flight messages and cooperative cleanup
        const stopped = ticks;
        await sleep(120);
        expect(ticks).toBe(stopped);
        const again = await scheduler.call('automation', 'cancel', ['cross-worker']) as {value: boolean};
        expect(again.value).toBe(false);
    } finally { await scheduler.shutdown(); fs.rmSync(directory, {recursive:true, force:true}); }
}, 5000);
