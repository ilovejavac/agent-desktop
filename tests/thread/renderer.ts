import { desktop, events, recoverJob } from '../../src/shared/lib/ipc.ts';
import { createElement, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import AutomationPage from '../../src/pages/automation/index.tsx';
import { useJob } from '../../src/shared/lib/use-job.ts';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
export async function ready() {
    assert(await desktop.probe.echo(42) === 42, 'echo');
    assert(await desktop.app.ping() === 'pong', 'legacy app');
    assert(await desktop.shell.openExternal('file:///not-opened') === false, 'legacy shell');
    const jobId = crypto.randomUUID();
    let count = 0;
    const off = events.legacy.item(p => { if (p.jobId === jobId) count++; });
    await desktop.legacy.produce(jobId, 'fixture', 3);
    await sleep(120);
    off();
    await desktop.legacy.produce(jobId, 'fixture', 1);
    await sleep(30);
    assert(count === 3, 'legacy events and cleanup');
    let privateCount = 0; let broadcastCount = 0;
    const offBroadcast = events.automation.item(() => broadcastCount++);
    const job = await desktop.automation.produce('fixture', 3);
    const offPrivate = job.events.item(() => privateCount++);
    assert(await job.result === 3, 'task result');
    offPrivate(); offBroadcast();
    assert(privateCount === 3 && broadcastCount === 0, 'private events cannot leak to broadcast');
    const restored = await recoverJob(job.id);
    assert(restored.state === 'succeeded' && await restored.result === 3, 'cached result recovery');
    return true;
}
export async function delayedAcceptance() {
    const pending = desktop.automation.produce('delayed renderer', 3);
    await Promise.resolve(); // send the request, then keep the renderer busy past the old 1s grace period
    const until = performance.now() + 1200;
    while (performance.now() < until) {}
    const job = await pending;
    const items: number[] = [];
    const off = job.events.item(item => items.push(item.index));
    try {
        assert(await job.result === 3, 'delayed task result');
        assert(items.join(',') === '0,1,2', `immediate subscription lost initial events: ${items}`);
        return items;
    } finally { off(); }
}
export async function oversizedResult() {
    const value = await desktop.probe.ordinaryEnvelope();
    assert(value.kind === 'task-accepted' && value.jobId === 'business', 'ordinary result cannot become a job');
    const job = await desktop.probe.largeResult(5 * 1024 * 1024);
    assert((await job.result).length === 5 * 1024 * 1024, 'large connected result');
    const restored = await recoverJob(job.id);
    assert(restored.state === 'succeeded', 'uncached result must preserve success state');
    assert(await restored.result.then(() => '', error => error.code) === 'JOB_RESULT_NOT_CACHED', 'explicit uncached result error');
    assert((await job.result).length === 5 * 1024 * 1024, 'local result survives cache policy');
    return { bytes: 5 * 1024 * 1024, state: restored.state };
}
export async function hookLifecycle() {
    const task = await desktop.automation.produce('hook lifecycle', 30);
    let received = 0;
    let lateSubscribe!: () => () => void;
    let mounted!: () => void;
    const ready = new Promise<void>(resolve => { mounted = resolve; });
    function Probe() {
        const { job, error } = useJob(task.id);
        useEffect(() => {
            if (error) throw error;
            if (!job) return;
            // Deliberately do not return off: useJob owns cleanup for this component.
            job.events.item(() => received++);
            lateSubscribe = () => job.events.item(() => {});
            mounted();
        }, [job, error]);
        return null;
    }
    const element = document.createElement('div'); document.body.append(element);
    const root = createRoot(element);
    root.render(createElement(Probe));
    await ready;
    await sleep(90);
    root.unmount(); element.remove();
    const before = received;
    let lateSubscriptionRejected = false;
    try { lateSubscribe()(); } catch (error) {
        lateSubscriptionRejected = error instanceof Error && 'code' in error && error.code === 'JOB_VIEW_DISPOSED';
    }
    assert(before > 0, 'hook received live stream');
    assert(await task.result === 30, 'hook unmount must not cancel task');
    assert(received === before, 'hook unmount must detach subscriptions');
    return { received: before, result: 30, lateSubscriptionRejected };
}
export async function hookIdentity() {
    const first = await desktop.automation.produce('first hook id', 30);
    const second = await desktop.automation.produce('second hook id', 30);
    let wrongIdentity = 0;
    let ready!: () => void;
    function Probe({ id }: { id: typeof first.id }) {
        const { job } = useJob(id);
        if (job && job.id !== id) wrongIdentity++;
        useEffect(() => { if (job?.id === id) ready(); }, [job, id]);
        return null;
    }
    const element = document.createElement('div'); document.body.append(element);
    const root = createRoot(element);
    try {
        for (const id of [first.id, second.id]) {
            const mounted = new Promise<void>(resolve => { ready = resolve; });
            flushSync(() => root.render(createElement(Probe, { id })));
            await mounted;
        }
    } finally { root.unmount(); element.remove(); }
    await Promise.all([first.result, second.result]);
    return wrongIdentity;
}
export async function hookStateChanges() {
    const blockers = Promise.all(Array.from({ length: 10 }, () => desktop.probe.wait(500)));
    const task = await desktop.probe.stateProbe();
    const states: string[] = [];
    let mounted!: () => void;
    const ready = new Promise<void>(resolve => { mounted = resolve; });
    function Probe() {
        const { job } = useJob(task.id);
        if (job) states.push(job.state);
        useEffect(() => { if (job) mounted(); }, [job]);
        return null;
    }
    const element = document.createElement('div'); document.body.append(element);
    const root = createRoot(element);
    try {
        root.render(createElement(Probe));
        await ready;
        await blockers;
        await sleep(60);
        assert(String(task.state) === 'running', 'state probe must actually be running');
        await task.abort();
        await sleep(60); // cleanup is still pending, so cancelling must be visible
        assert(task.state === 'cancelling', 'state probe must still be cleaning up');
        await task.result.catch(() => {});
        await sleep(30);
        return states;
    } finally { root.unmount(); element.remove(); }
}
export async function nativeDuplicateSubscriptions() {
    const id = crypto.randomUUID();
    let count = 0;
    const listener = (payload: { jobId: string }) => { if (payload.jobId === id) count++; };
    const off1 = events.legacy.item(listener);
    const off2 = events.legacy.item(listener);
    try {
        await desktop.legacy.produce(id, 'duplicate', 1);
        await sleep(40);
        const before = count;
        off1(); off1();
        await desktop.legacy.produce(id, 'remaining', 1);
        await sleep(40);
        return { before, after: count };
    } finally { off1(); off2(); }
}
export async function pendingPageUnmount() {
    sessionStorage.removeItem('automationJobId');
    const element = document.createElement('div'); document.body.append(element);
    const root = createRoot(element);
    let subscriptions = 0;
    const original = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function(message: any, ...rest: any[]) {
        if (message?.kind === 'task-subscribe') subscriptions++;
        return original.call(this, message, ...rest);
    };
    let id: string | null = null;
    try {
        flushSync(() => root.render(createElement(AutomationPage)));
        element.querySelector('button')!.click();
        root.unmount(); element.remove(); // submission has started but the handle has not arrived
        for (let attempt = 0; attempt < 100 && !id; attempt++) {
            await sleep(10);
            id = sessionStorage.getItem('automationJobId');
        }
        assert(id, 'submitted job id was not saved');
    } finally { MessagePort.prototype.postMessage = original; }
    const job = await recoverJob(id);
    assert(await job.result === 100, 'pending page unmount must preserve background work');
    // The app-owned session holds exactly one item+done subscription; the page itself adds none.
    assert(subscriptions === 2, `unmounted page must not own private subscriptions: ${subscriptions}`);
    return { subscriptions, result: 100 };
}
export async function pageRemount() {
    sessionStorage.removeItem('automationJobId');
    const itemsIn = (host: HTMLElement) => [...host.querySelectorAll('li')]
        .map(item => item.textContent ?? '').filter(text => text.startsWith('#'));
    const statusIn = (host: HTMLElement) => host.textContent?.match(/状态：\S+/)?.[0] ?? 'no-status';
    let subscriptions = 0;
    const original = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function(message: any, ...rest: any[]) {
        if (message?.kind === 'task-subscribe') subscriptions++;
        return original.call(this, message, ...rest);
    };
    const host = document.createElement('div'); document.body.append(host);
    const root = createRoot(host);
    try {
        flushSync(() => root.render(createElement(AutomationPage)));
        host.querySelector('button')!.click();
        const live = performance.now() + 2000;
        while (itemsIn(host).length < 2 && performance.now() < live) await sleep(20);
        const before = itemsIn(host).length;
        assert(before >= 2 && before < 100, `page stream did not start: ${before} items, ${statusIn(host)}`);
        root.unmount(); host.remove();
        await sleep(700); // the page is gone; the app-owned task keeps producing without it
        const back = document.createElement('div'); document.body.append(back);
        const restored = createRoot(back);
        try {
            flushSync(() => restored.render(createElement(AutomationPage)));
            const atReturn = itemsIn(back).length;
            const subscribedAtReturn = subscriptions;
            const until = performance.now() + 5000;
            while (itemsIn(back).length < 100 && performance.now() < until) await sleep(20);
            const after = itemsIn(back);
            assert(after.length === 100, `page remount lost the stream: ${atReturn} -> ${after.length} (${statusIn(back)})`);
            assert(after[0].includes('#000') && after[99].includes('#099'), `remount replayed a partial stream: ${after[0]}`);
            assert(subscriptions === subscribedAtReturn, `page remount re-subscribed the same job: ${subscribedAtReturn} -> ${subscriptions}`);
            return { before, atReturn, after: after.length, subscriptions };
        } finally { restored.unmount(); back.remove(); }
    } finally { MessagePort.prototype.postMessage = original; }
}
let observed: { job: Awaited<ReturnType<typeof recoverJob>>; count: number; off(): void } | undefined;
export async function startObserved() {
    const job = await desktop.automation.produce('two renderers', 70);
    await observe(job.id);
    return job.id;
}
export async function observe(id: string) {
    const job = await recoverJob(id);
    const entry = { job, count: 0, off: () => {} };
    entry.off = job.events.item(() => entry.count++);
    observed = entry;
    return true;
}
export function observationCount() { return observed?.count ?? 0; }
export async function finishObserved() {
    assert(observed, 'observation missing');
    assert(await observed.job.result === 70, 'closing another renderer must not cancel shared task');
    assert(observed.count > 0, 'remaining renderer keeps receiving');
    observed.off();
    return observed.count;
}
export async function load() {
    const ticks: number[] = [];
    let second = 0;
    let finished!: () => void;
    const done = new Promise<void>(r => { finished = r; });
    const off = events.stream.tick(p => ticks.push(p.at));
    const offSecond = events.stream.tick(() => second++);
    const offDone = events.stream.done(() => finished());
    const jobs = Array.from({ length: 140 }, () => desktop.probe.sync(35).then(() => 'ok', e => e.code));
    assert(await desktop.stream.start(30, 20) === 'started', 'void start result');
    // Detached Promise does not occupy the worker execution slot.
    await desktop.stream.status();
    await done;
    offSecond();
    const secondBefore = second;
    await desktop.stream.start(3, 10);
    await sleep(100);
    off(); offDone();
    const results = await Promise.all(jobs);
    assert(ticks.length === 33 && secondBefore === 30 && second === 30, 'subscription cleanup');
    assert(results.includes('QUEUE_FULL'), 'queue must reject excess');
    const gaps = ticks.slice(1, 30).map((at, i) => at - ticks[i]);
    return { tickCount: ticks.length, streamGapsMs: { min: Math.min(...gaps), max: Math.max(...gaps),
        mean: gaps.reduce((a, b) => a + b, 0) / gaps.length },
        queue: { accepted: results.filter(x => x === 'ok').length, full: results.filter(x => x === 'QUEUE_FULL').length } };
}
export async function workerCrash() {
    const failed = await desktop.probe.crash().then(() => false, e => e.code);
    assert(failed === 'WORKER_EXIT', 'worker crash should reject');
    assert(await desktop.probe.echo(123) === 123, 'worker replacement');
    return failed;
}
export async function beginRefresh() {
    const before = await desktop.stream.status();
    await desktop.stream.start(10, 50);
    const job = await desktop.automation.produce('refresh', 30);
    return { before, jobId: job.id };
}
export async function afterRefresh(input: { before: number; jobId: string }) {
    await sleep(650);
    const restored = await recoverJob(input.jobId);
    assert(await restored.result === 30, 'refresh must not cancel app-owned task');
    const after = await desktop.stream.status();
    assert(after === input.before + 1, 'refresh must not stop detached started work');
    let replay = 0;
    const off = events.stream.tick(() => replay++);
    await sleep(60); off();
    assert(replay === 0, 'disconnected events must not replay');
    return { before: input.before, after, replay, taskResult: 30 };
}
let crashResult: Promise<unknown>;
export function beginUtilityCrash() {
    crashResult = desktop.probe.wait(3000).then(() => 'unexpected-success', e => e.code);
    return true;
}
export async function afterUtilityCrash() {
    assert(await crashResult === 'DISCONNECTED', 'old utility request must fail');
    // Awaiting readiness, not retrying the previous business request.
    assert(await desktop.probe.echo(9) === 9, 'utility recovery');
    return 'DISCONNECTED';
}
export async function queueTimeout(capacity: number) {
    for (let i = 0; i < capacity; i++) void desktop.probe.hang().catch(() => {});
    const start = Date.now();
    const code = await desktop.probe.echo(0).then(() => 'unexpected-success', e => e.code);
    const elapsed = Date.now() - start;
    assert(code === 'QUEUE_TIMEOUT' && elapsed >= 30_000 && elapsed < 33_000, '30 second queue timeout');
    return { code, elapsed };
}
export async function beginShutdown() {
    void desktop.probe.hang().catch(() => {});
    return true;
}
