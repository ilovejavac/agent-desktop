import { expect, test } from 'bun:test';
import { ModuleProcess } from '../../electron/thread/process-lifecycle.ts';

test('concurrent demand shares startup; crash retries once, failed recovery waits for demand', async () => {
    const children: { ready(): void; exit(): void }[] = [];
    const lifecycle = new ModuleProcess(
        (ready, exit) => {
            const child = { ready, exit };
            children.push(child);
            return child;
        },
        () => {},
        () => {},
    );
    const first = lifecycle.start();
    expect(lifecycle.start()).toBe(first);
    children[0].ready();
    await first;
    expect(lifecycle.current).toBe(children[0]);
    children[0].exit();
    expect(lifecycle.current).toBeUndefined();
    expect(children.length).toBe(2);
    children[1].exit();
    await Promise.resolve();
    expect(children.length).toBe(2);
    const third = lifecycle.start();
    children[2].ready();
    await third;
    lifecycle.stop();
    children[2].exit();
    expect(children.length).toBe(3);
    await expect(lifecycle.start()).rejects.toThrow('SHUTDOWN');
});
test('a replacement that repeatedly readies then crashes cannot form a restart loop', async () => {
    const children: { ready(): void; exit(): void }[] = [];
    const lifecycle = new ModuleProcess(
        (ready, exit) => {
            const child = { ready, exit };
            children.push(child);
            return child;
        },
        () => {},
        () => {},
    );
    try {
        const initial = lifecycle.start();
        children[0].ready();
        await initial;
        children[0].exit();
        children[1].ready();
        children[1].exit();
        expect(children.length).toBe(2);
        const demanded = lifecycle.start();
        children[2].ready();
        await demanded;
        children[2].exit();
        expect(children.length).toBe(4); // actual use re-arms one automatic recovery
    } finally {
        lifecycle.stop();
    }
});

test('shutdown immediately rejects an in-flight startup and clears its startup deadline', async () => {
    let ready!: () => void;
    let kills = 0;
    const child = {};
    const lifecycle = new ModuleProcess(
        (onReady) => {
            ready = onReady;
            return child;
        },
        () => {},
        () => kills++,
        20,
    );
    const result = lifecycle.start().catch((error) => error.message);
    expect(lifecycle.stop()).toBe(child);
    ready();
    expect(await result).toBe('SHUTDOWN');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(kills).toBe(0); // host now owns the single app-wide shutdown deadline
    expect(lifecycle.current).toBeUndefined();
});

test('initial fork failure does not loop and does not block another module', async () => {
    let attempts = 0;
    const failed = new ModuleProcess(
        () => {
            attempts++;
            throw Error('fork failed');
        },
        () => {},
        () => {},
    );
    await expect(failed.start()).rejects.toThrow('fork failed');
    await Promise.resolve();
    expect(attempts).toBe(1);
    await expect(failed.start()).rejects.toThrow('fork failed');
    expect(attempts).toBe(2);
});
