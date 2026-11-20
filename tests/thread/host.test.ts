import { expect, test } from 'bun:test';
import { build } from 'esbuild';
import { EventEmitter, once, setMaxListeners } from 'node:events';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';
import path from 'node:path';

async function fixture(cooperative: boolean, groups = "['a', 'probe']") {
    const built = await build({
        entryPoints: ['electron/thread/host.ts'],
        bundle: true,
        write: false,
        platform: 'node',
        format: 'cjs',
        external: ['electron'],
        alias: { '~': process.cwd() },
        plugins: [
            {
                name: 'two-module-routes',
                setup(b) {
                    b.onLoad({ filter: /service\.generated\.ts$/ }, () => ({
                        contents: `export const threadGroups = ${groups};`,
                        loader: 'ts',
                    }));
                },
            },
        ],
    });
    const deadlines: number[] = [];
    const children: Child[] = [];
    class Child extends EventEmitter {
        exited = false;
        killed = false;
        postMessage() {
            if (cooperative) queueMicrotask(() => this.emit('message', { kind: 'stopped' }));
        }
        kill() {
            if (this.killed) return;
            this.killed = true;
            setTimeout(() => {
                this.exited = true;
                this.emit('exit', 0);
            }, 30);
        }
    }
    const electron = {
        ipcMain: new EventEmitter(),
        utilityProcess: {
            fork() {
                const child = new Child();
                children.push(child);
                queueMicrotask(() => child.emit('message', { kind: 'ready' }));
                return child;
            },
        },
    };
    const imports: Record<string, unknown> = {
        electron,
        'node:path': path,
        'node:crypto': { randomUUID },
        'node:events': { once, setMaxListeners },
    };
    const module = { exports: {} as { ThreadHost: new (directory: string) => { start(): void; shutdown(): Promise<void> } } };
    vm.runInNewContext(built.outputFiles[0].text, {
        module,
        exports: module.exports,
        process: { env: {} },
        console,
        setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms === 10_000 ? 50 : ms),
        clearTimeout,
        AbortSignal: {
            timeout(ms: number) {
                deadlines.push(ms);
                return AbortSignal.timeout(50);
            },
        },
        require: (name: string) => {
            if (!Object.hasOwn(imports, name)) throw Error(`Unexpected fixture import: ${name}`);
            return imports[name];
        },
    });
    const host = new module.exports.ThreadHost(path.resolve('.pi/unused-host-fixture'));
    host.start();
    await Promise.resolve();
    return { host, children, deadlines };
}

test('cooperative host shutdown waits for actual utility exit, not only stopped acknowledgement', async () => {
    const { host, children } = await fixture(true);
    await host.shutdown();
    expect(children.every((child) => child.exited)).toBe(true);
});

test('all utilities share one application deadline and timeout prevents restart', async () => {
    const { host, children, deadlines } = await fixture(false);
    const pending = host.shutdown();
    expect(host.shutdown()).toBe(pending);
    await pending;
    expect(deadlines).toEqual([12_000]);
    expect(children.every((child) => child.killed)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(children.length).toBe(2);
});

test('lazy 池启动时不 fork，等第一次连接才起进程', async () => {
    // highlight 在 pools.ts 里是 lazy + minWorkers 0
    const { host, children } = await fixture(true, "['a', 'highlight']");
    try {
        expect(children).toHaveLength(1); // 只有非懒池 'a' 被预启动
    } finally {
        await host.shutdown();
    }
});
