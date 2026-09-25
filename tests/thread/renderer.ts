import { desktop, events } from '../../src/shared/lib/ipc.ts';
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
    return true;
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
    return before;
}
export async function afterRefresh(before: number) {
    await sleep(650);
    const after = await desktop.stream.status();
    assert(after === before + 1, 'refresh must not stop detached started work');
    let replay = 0;
    const off = events.stream.tick(() => replay++);
    await sleep(60); off();
    assert(replay === 0, 'disconnected events must not replay');
    return { before, after, replay };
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
