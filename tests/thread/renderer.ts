import { desktop, events, recoverJob } from '../../src/shared/lib/ipc.ts';
import { createElement, Profiler, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import AutomationPage from '../../src/pages/automation/index.tsx';
import { AutomationControls, AutomationJobStatus } from '../../src/features/automation/index.ts';
import { automationSession } from '../../src/features/automation/model/session.ts';
import { useJob } from '../../src/shared/lib/use-job.ts';
import { connectDesktopChat } from '../../src/features/chat/model/desktop-source.ts';
import { ChatSession } from '../../src/features/chat/model/session.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function assert(value: unknown, message: string): asserts value {
    if (!value) throw new Error(message);
}
const modulePorts = new Map<string, MessagePort>();
window.addEventListener('message', (event) => {
    if (event.source === window && event.data?.type === 'wali:thread-port' && event.ports[0])
        modulePorts.set(event.data.group, event.ports[0]);
});

let chatHistorySession: string;
export async function businessPools() {
    const code = 'const answer = 42';
    const highlighted = await desktop.highlight.tokens(code, 'ts');
    assert(highlighted && highlighted.palette.length > 1 && highlighted.lines.length === 1, 'highlight result missing');
    const sessionId = `fixture-${crypto.randomUUID()}`;
    const requestId = crypto.randomUUID();
    const status = Promise.withResolvers<string>();
    const started = Promise.withResolvers<void>();
    const unsubscribe = events.chatRuntime.event((value) => {
        if (value.sessionId !== sessionId || value.requestId !== requestId) return;
        if ('status' in value) status.resolve(value.status);
        else if (value.event.type === 'agent_start' || value.event.type === 'turn_start') started.resolve();
    });
    const timeout = sleep(8000).then(() => 'missing');
    try {
        assert(await desktop.chatRuntime.send(sessionId, 'Reply with OK', requestId) === requestId, 'chat request was not accepted');
        const firstEvent = await Promise.race([started.promise.then(() => 'started'), status.promise, timeout]);
        assert(firstEvent === 'started', `chat did not push a start event: ${firstEvent}`);
        const reopened = new ChatSession();
        const connection = connectDesktopChat(reopened, sessionId, () => {});
        try {
            await connection.ready;
            assert(reopened.getSnapshot().status === 'running', 'reopened chat did not attach to the running request');
            await connection.stop();
        } finally {
            connection.dispose();
        }
        const terminal = await Promise.race([status.promise, timeout]);
        assert(terminal === 'cancelled', `chat terminal event: ${terminal}`);
        chatHistorySession = sessionId;
        return { highlight: highlighted.palette.length, accepted: true, firstEvent, terminal };
    } finally {
        unsubscribe();
    }
}

export async function expandShared() {
    const jobs = await Promise.all(Array.from({ length: 25 }, () => desktop.automation.produce('expand shared', 15)));
    const results = await Promise.all(jobs.map((job) => job.result));
    assert(results.every((count) => count === 15), 'shared expansion lost a task');
}

let chatDisconnected: Promise<void>;
export function armChatCrash() {
    chatDisconnected = new Promise<void>((resolve, reject) => {
        const port = modulePorts.get('chatRuntime')!;
        const timeout = setTimeout(() => reject(new Error('chat connection survived Bun crash')), 5000);
        port.addEventListener('close', () => {
            clearTimeout(timeout);
            resolve();
        }, { once: true });
    });
}

export async function afterChatCrash() {
    const [job, highlight] = await Promise.all([
        desktop.automation.produce('isolation', 2),
        desktop.highlight.tokens('const survived = true', 'ts'),
        chatDisconnected,
    ]);
    assert(highlight && await job.result === 2, 'other business pools failed after chat crash');
    const message = await desktop.chatRuntime.send('fixture', ' ').then(() => '', (error) => error.message);
    assert(message === 'INVALID_PROMPT', `chat pool did not reconnect: ${message}`);
    const history = await desktop.chatRuntime.history(chatHistorySession);
    assert(history.length === 1 && history[0].status === 'cancelled', `chat history missing after restart: ${JSON.stringify(history.map(({ status }) => status))}`);
    const content = history[0].user.content;
    const prompt = typeof content === 'string' ? content : content.map((part) => part.text ?? '').join('');
    assert(prompt === 'Reply with OK', `chat history prompt mismatch: ${JSON.stringify(prompt)}`);
    return { shared: 2, highlight: highlight.palette.length, chat: message };
}

export async function recoveryBoundaries() {
    const plain = await desktop.probe.noSnapshot();
    await sleep(150);
    plain.events.tick(() => {});
    for (let i = 0; i < 200 && !plain.recoveryError; i++) await sleep(5);
    const missing = (plain.recoveryError as { code?: string } | undefined)?.code;
    assert(missing === 'JOB_SNAPSHOT_UNAVAILABLE', `missing provider: ${missing}`);
    await plain.abort();
    await plain.result.catch(() => {});
    const stale = await desktop.probe.staleSnapshot();
    let applied = false;
    stale.snapshots(() => {
        applied = true;
    });
    await sleep(250);
    const cause = await stale.recover().then(
        () => null,
        (error) => error.code,
    );
    assert(cause === 'JOB_REPLAY_EXPIRED' && !applied, `stale snapshot must fail before application: ${cause}/${applied}`);
    await stale.abort();
    await stale.result.catch(() => {});
    const oversized = await desktop.probe.binary(true);
    const largeError = await oversized.result.then(
        () => null,
        (error) => error.code,
    );
    assert(largeError === 'EVENT_TOO_LARGE', `encoded limit +1: ${largeError}`);
    return { missing, stale: cause, oversized: largeError };
}
let binaryJob: Awaited<ReturnType<typeof desktop.probe.binary>>;
let firstBinaryLength = 0;
export async function beginBinaryReplay() {
    binaryJob = await desktop.probe.binary(false);
    binaryJob.events.binary((value) => {
        firstBinaryLength = value.bytes.length;
        assert(value.bytes[0] === 17 && value.bytes.at(-1) === 17, 'initial transferred bytes mutated');
        value.bytes.fill(55); // another renderer must still replay 17
    });
    await sleep(50);
    assert(firstBinaryLength > 250_000, 'initial binary event missing');
    return binaryJob.id;
}
export async function readBinaryReplay(id: string) {
    const job = (await recoverJob(id)) as Awaited<ReturnType<typeof desktop.probe.binary>>;
    let length = 0;
    job.events.binary((value) => {
        length = value.bytes.length;
        assert(value.bytes[0] === 17 && value.bytes.at(-1) === 17, 'retained bytes detached or mutated by first recipient');
    });
    const result = await job.result;
    assert(result.encodedBytes === 256 * 1024 && length === result.payloadBytes, 'exact encoded limit did not survive native replay');
    return result;
}

export async function binarySnapshot() {
    const bytes = new Uint8Array([19, 27, 42, 81]);
    const job = await desktop.probe.binarySnapshot(bytes);
    const snapshot = Promise.withResolvers<{ buffer: ArrayBuffer; view: DataView; bytes: Uint8Array }>();
    job.snapshots(snapshot.resolve);
    try {
        await job.recover();
        const value = await snapshot.promise;
        assert(value.buffer instanceof ArrayBuffer && value.view instanceof DataView && value.bytes instanceof Uint8Array, 'snapshot changed binary types');
        assert(value.view.getUint8(0) === 27 && value.bytes.join() === '19,27,42,81', 'snapshot corrupted binary payload');
        assert(value.bytes.buffer === value.buffer && value.view.buffer === value.buffer, 'snapshot lost aliased binary views');
        return { bytes: value.bytes.length };
    } finally {
        await job.abort();
        await job.result.catch(() => {});
    }
}

export async function liveReconnect() {
    const job = await desktop.automation.simulate('reconnect', 300, 2);
    const items: string[] = [];
    let snapshots = 0;
    const offSnapshot = job.snapshots((value) => {
        snapshots++;
        items.splice(0, items.length, ...value.items.map((item) => item.text));
    });
    const off = job.events.item((item) => {
        assert(item.index === items.length, 'reconnect stream gap or duplicate');
        items.push(item.text);
    });
    await sleep(60);
    const before = items.length;
    assert(before > 0, 'reconnect initial state missing');
    modulePorts.get('automation')!.dispatchEvent(new Event('messageerror'));
    const result = await job.result;
    off();
    offSnapshot();
    assert(
        items.length === 300 &&
            JSON.stringify(items) === JSON.stringify(Array.from({ length: result.total }, (_, index) => `${result.text} · ${index}`)),
        'reconnect must retain original state and replay only suffix',
    );
    return { before, after: items.length, snapshots, state: job.state };
}

export async function slowConsumerRecovery() {
    let slowId: string | undefined;
    let withheld = 0,
        recoveries = 0;
    const original = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (message: any, ...rest: any[]) {
        if (message.jobId === slowId) {
            if (message.kind === 'task-resume') recoveries++;
            if (message.kind === 'ack' && recoveries < 2) {
                withheld++;
                return;
            }
        }
        return original.call(this, message, ...rest);
    };
    try {
        const slow = await desktop.automation.simulate('slow consumer', 600, 2);
        slowId = slow.id;
        const fast = await desktop.automation.simulate('fast consumer', 600, 2);
        let slowCount = 0,
            fastCount = 0;
        slow.snapshots((snapshot) => {
            slowCount = snapshot.items.length;
        });
        fast.snapshots((snapshot) => {
            fastCount = snapshot.items.length;
        });
        slow.events.item((item) => {
            assert(item.index === slowCount, 'slow recovery continuity');
            slowCount++;
        });
        fast.events.item((item) => {
            assert(item.index === fastCount, 'fast consumer continuity');
            fastCount++;
        });
        const results = await Promise.all([slow.result, fast.result]);
        assert(withheld === 64 && recoveries === 2, `slow recovery not exercised: ${withheld}/${recoveries}`);
        assert(
            slowCount === 600 && fastCount === 600 && results.every((result) => result.total === 600),
            'consumer affected producer or other job',
        );
        return { withheld, recoveries, slowCount, fastCount };
    } finally {
        MessagePort.prototype.postMessage = original;
    }
}

export async function beginSnapshotRefresh() {
    const job = await desktop.automation.simulate('renderer rebuild', 2000, 2);
    await sleep(400); // more than one entire private replay window before any subscription
    return job.id;
}
export async function afterSnapshotRefresh(id: string) {
    const job = (await recoverJob(id)) as Awaited<ReturnType<typeof desktop.automation.simulate>>;
    const items: string[] = [];
    let snapshots = 0,
        baseline = 0,
        increments = 0;
    const offSnapshot = job.snapshots((value) => {
        snapshots++;
        baseline = value.items.length;
        items.splice(0, items.length, ...value.items.map((item) => item.text));
    });
    const off = job.events.item((item) => {
        assert(item.index === items.length, 'snapshot handoff gap or duplicate');
        items.push(item.text);
        increments++;
    });
    const result = await job.result;
    off();
    offSnapshot();
    assert(snapshots === 1 && baseline > 64 && increments > 0, `snapshot path not exercised: ${snapshots}/${baseline}/${increments}`);
    assert(
        JSON.stringify(items) === JSON.stringify(Array.from({ length: result.total }, (_, index) => `${result.text} · ${index}`)),
        'snapshot plus increments must reconstruct complete state',
    );
    return { snapshots, baseline, increments, total: items.length };
}

export async function dualAutomation() {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    let controlRenders = 0;
    flushSync(() =>
        root.render(
            createElement(
                Profiler,
                { id: 'unrelated-B-controls', onRender: () => controlRenders++ },
                createElement(AutomationControls, { slot: 'B' }),
            ),
        ),
    );
    const baseline = controlRenders;
    await automationSession.start('A', 'isolated A', 500, 2);
    const aId = automationSession.slot('A').getSnapshot().id!;
    const a = automationSession.entry(aId);
    await sleep(100);
    assert(controlRenders === baseline, 'A stream rerendered unrelated B inputs');
    root.unmount();
    host.remove();
    await automationSession.start('B', 'isolated B', 500, 2);
    const bId = automationSession.slot('B').getSnapshot().id!;
    const b = automationSession.entry(bId);
    const view = document.createElement('div');
    document.body.append(view);
    const page = createRoot(view);
    try {
        flushSync(() => page.render(createElement(AutomationPage)));
        await sleep(80);
        view.querySelector<HTMLButtonElement>('[data-select="B"]')!.click();
        await sleep(30);
        assert(view.querySelector('[data-results]')?.getAttribute('data-results') === bId, 'B selection identity');
        assert((view.querySelector('[data-results]')?.textContent ?? '').includes('B: isolated B'), 'B displays A content');
        const beforeHidden = b.data.count.getSnapshot();
        view.querySelector<HTMLButtonElement>('[data-toggle-results]')!.click();
        await sleep(80);
        assert(!view.querySelector('[data-results]'), 'hidden result component still mounted');
        assert(b.data.count.getSnapshot() > beforeHidden, 'hidden UI stopped receiving events');
        view.querySelector<HTMLButtonElement>('[data-toggle-results]')!.click();
        await sleep(30);
        assert(view.querySelector('[data-results]')?.getAttribute('data-results') === bId, 'remounted result identity');
        await automationSession.stop(aId);
        assert(
            (await a.job.result.then(
                () => '',
                (error) => error.code,
            )) === 'ABORT_ERR',
            'A cancellation',
        );
        assert((await b.job.result).total === 500, 'B affected by A cancellation');
        assert(b.data.count.getSnapshot() === 500, 'unobserved/observed B cumulative state');
        return { a: a.job.state, b: b.job.state, bCount: b.data.count.getSnapshot(), unrelatedControlRenders: controlRenders - baseline };
    } finally {
        page.unmount();
        view.remove();
    }
}
/**
 * 流式期间状态行的重渲染隔离：数字在动，但状态源不通知、DOM 不重建。
 * 靠 MutationObserver + 源通知计数钉住，不用肉眼判断。
 */
export async function statusRowIsolation() {
    await automationSession.start('B', 'status row', 300, 20);
    const id = automationSession.slot('B').getSnapshot().id!;
    const tracked = automationSession.entry(id);
    let statusNotifies = 0;
    const original = tracked.status.flush.bind(tracked.status);
    tracked.status.flush = () => {
        statusNotifies++;
        original();
    };

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    try {
        flushSync(() => root.render(createElement(AutomationJobStatus, { id })));
        const row = host.querySelector('[data-job-status]')!;
        const digitsBefore = host.querySelector('[data-item-count]')!;
        const nodesBefore = row.querySelectorAll('*').length;
        let characterData = 0,
            childList = 0;
        const observer = new MutationObserver((records) => {
            for (const record of records)
                if (record.type === 'characterData') characterData++;
                else childList++;
        });
        observer.observe(row, { characterData: true, childList: true, subtree: true });
        await sleep(600);
        observer.disconnect();

        const digitsAfter = host.querySelector('[data-item-count]')!;
        const shown = Number(digitsAfter.getAttribute('data-item-count'));
        // 只有一个数字在变：一次数据一条文本变更。
        assert(characterData > 0 && shown > 0, `status row count never moved: ${characterData}/${shown}`);
        // 但状态行没有被重建：没有节点增删，连那个 span 都是同一个实例。
        assert(
            childList === 0 && digitsAfter === digitsBefore && row.querySelectorAll('*').length === nodesBefore,
            `streaming rebuilt the status row DOM: childList=${childList}, sameSpan=${digitsAfter === digitsBefore}`,
        );
        // 状态源整段没通知（最多允许一次 queued→running 迁移）。
        assert(statusNotifies <= 1, `status source notified while only the item count changed: ${statusNotifies}`);
        return { characterData, childList, statusNotifies, shown, elapsedMs: Math.round(tracked.data.count.getSnapshot() * 20) };
    } finally {
        root.unmount();
        host.remove();
        await automationSession.stop(id);
    }
}
export async function ready() {
    assert((await desktop.probe.echo(42)) === 42, 'echo');
    assert((await desktop.app.ping()) === 'pong', 'legacy app');
    assert((await desktop.shell.openExternal('file:///not-opened')) === false, 'legacy shell');
    const jobId = crypto.randomUUID();
    let count = 0;
    const off = events.legacy.item((p) => {
        if (p.jobId === jobId) count++;
    });
    await desktop.legacy.produce(jobId, 'fixture', 3);
    await sleep(120);
    off();
    await desktop.legacy.produce(jobId, 'fixture', 1);
    await sleep(30);
    assert(count === 3, 'legacy events and cleanup');
    let privateCount = 0;
    let broadcastCount = 0;
    const offBroadcast = events.automation.item(() => broadcastCount++);
    const job = await desktop.automation.produce('fixture', 3);
    const offPrivate = job.events.item(() => privateCount++);
    assert((await job.result) === 3, 'task result');
    offPrivate();
    offBroadcast();
    assert(privateCount === 3 && broadcastCount === 0, 'private events cannot leak to broadcast');
    const restored = await recoverJob(job.id);
    assert(restored.state === 'succeeded' && (await restored.result) === 3, 'cached result recovery');
    return true;
}
export async function delayedAcceptance() {
    const pending = desktop.automation.produce('delayed renderer', 60);
    const short = desktop.automation.produce('finishes while renderer is busy', 3);
    await Promise.resolve(); // Tasks must continue while Renderer cannot consume or subscribe.
    const until = performance.now() + 1200;
    while (performance.now() < until) {}
    const job = await pending;
    const items: number[] = [];
    const off = job.events.item((item) => items.push(item.index));
    try {
        assert((await job.result) === 60, 'delayed running task result');
        assert(items.join(',') === Array.from({ length: 60 }, (_, i) => i).join(','), `running window replay lost events: ${items}`);
        const completed = await short;
        assert((await completed.result) === 3, 'short job must complete without renderer activation');
        // Completed jobs release their log. The result is authoritative; no final snapshot is cached.
        assert(completed.state === 'succeeded', 'completed task state');
        return { runningReplay: items.length, completedWithoutRenderer: 3 };
    } finally {
        off();
    }
}
export async function oversizedResult() {
    const value = await desktop.probe.ordinaryEnvelope();
    assert(value.kind === 'task-accepted' && value.jobId === 'business', 'ordinary result cannot become a job');
    const job = await desktop.probe.largeResult(5 * 1024 * 1024);
    assert((await job.result).length === 5 * 1024 * 1024, 'large connected result');
    const restored = await recoverJob(job.id);
    assert(restored.state === 'succeeded', 'uncached result must preserve success state');
    assert(
        (await restored.result.then(
            () => '',
            (error) => error.code,
        )) === 'JOB_RESULT_NOT_CACHED',
        'explicit uncached result error',
    );
    assert((await job.result).length === 5 * 1024 * 1024, 'local result survives cache policy');
    return { bytes: 5 * 1024 * 1024, state: restored.state };
}
export async function hookLifecycle() {
    const task = await desktop.automation.produce('hook lifecycle', 30);
    let received = 0;
    let lateSubscribe!: () => () => void;
    let mounted!: () => void;
    const ready = new Promise<void>((resolve) => {
        mounted = resolve;
    });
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
    const element = document.createElement('div');
    document.body.append(element);
    const root = createRoot(element);
    root.render(createElement(Probe));
    await ready;
    await sleep(90);
    root.unmount();
    element.remove();
    const before = received;
    let lateSubscriptionRejected = false;
    try {
        lateSubscribe()();
    } catch (error) {
        lateSubscriptionRejected = error instanceof Error && 'code' in error && error.code === 'JOB_VIEW_DISPOSED';
    }
    assert(before > 0, 'hook received live stream');
    assert((await task.result) === 30, 'hook unmount must not cancel task');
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
        useEffect(() => {
            if (job?.id === id) ready();
        }, [job, id]);
        return null;
    }
    const element = document.createElement('div');
    document.body.append(element);
    const root = createRoot(element);
    try {
        for (const id of [first.id, second.id]) {
            const mounted = new Promise<void>((resolve) => {
                ready = resolve;
            });
            flushSync(() => root.render(createElement(Probe, { id })));
            await mounted;
        }
    } finally {
        root.unmount();
        element.remove();
    }
    await Promise.all([first.result, second.result]);
    return wrongIdentity;
}
export async function hookStateChanges() {
    const blockers = Promise.all(Array.from({ length: 10 }, () => desktop.probe.wait(500)));
    const task = await desktop.probe.stateProbe();
    const states: string[] = [];
    const running = Promise.withResolvers<void>();
    const cancelled = Promise.withResolvers<void>();
    function Probe() {
        const { job } = useJob(task.id);
        const state = job?.state;
        useEffect(() => {
            if (!state) return;
            states.push(state);
            if (state === 'running') running.resolve();
            if (state === 'cancelled') cancelled.resolve();
        }, [state]);
        return null;
    }
    const element = document.createElement('div');
    document.body.append(element);
    const root = createRoot(element);
    try {
        root.render(createElement(Probe));
        await blockers;
        const didRun = await Promise.race([running.promise.then(() => true), sleep(5000).then(() => false)]);
        assert(didRun, `state probe did not render running: ${states}`);
        await task.abort();
        await task.result.catch(() => {});
        const didCancel = await Promise.race([cancelled.promise.then(() => true), sleep(5000).then(() => false)]);
        assert(didCancel, `state probe did not render cancelled: ${states}`);
        return states;
    } finally {
        root.unmount();
        element.remove();
    }
}
export async function nativeDuplicateSubscriptions() {
    const id = crypto.randomUUID();
    let count = 0;
    const listener = (payload: { jobId: string }) => {
        if (payload.jobId === id) count++;
    };
    const off1 = events.legacy.item(listener);
    const off2 = events.legacy.item(listener);
    try {
        await desktop.legacy.produce(id, 'duplicate', 1);
        await sleep(40);
        const before = count;
        off1();
        off1();
        await desktop.legacy.produce(id, 'remaining', 1);
        await sleep(40);
        return { before, after: count };
    } finally {
        off1();
        off2();
    }
}
/**
 * React 受控控件要绕过它自己的 value tracker：用原型 setter 改值，再派发原生事件，
 * 这样 onChange 才会真的跑一遍（和用户操作等效）。
 */
function setControlValue(control: HTMLInputElement | HTMLSelectElement, value: string) {
    const select = control instanceof HTMLSelectElement;
    const prototype = select ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(control, value);
    control.dispatchEvent(new Event(select ? 'change' : 'input', { bubbles: true }));
}

/**
 * 页面默认参数是给"看清打字效果"用的（300 条 / 80 ms 一条）。
 * 下面两个场景要的是"1000 条在几秒内跑完"，所以先把参数改成极速跑一次，再点开始。
 */
function configurePage(host: HTMLElement, count: number, paceMs: string) {
    setControlValue(host.querySelector<HTMLInputElement>('input[type="number"]')!, String(count));
    setControlValue(host.querySelector<HTMLSelectElement>('select')!, paceMs);
}
export async function pendingPageUnmount() {
    const element = document.createElement('div');
    document.body.append(element);
    const root = createRoot(element);
    let subscriptions = 0;
    const original = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (message: any, ...rest: any[]) {
        if (message?.kind === 'task-subscribe' || message?.kind === 'task-resume') subscriptions++;
        return original.call(this, message, ...rest);
    };
    let id: string | null = null;
    const previousId = automationSession.slot('A').getSnapshot().id;
    try {
        flushSync(() => root.render(createElement(AutomationPage)));
        configurePage(element, 1000, '2');
        element.querySelector('button')!.click();
        root.unmount();
        element.remove(); // submission has started but the handle has not arrived
        for (let attempt = 0; attempt < 100 && !id; attempt++) {
            await sleep(10);
            const currentId = automationSession.slot('A').getSnapshot().id;
            id = currentId !== previousId ? currentId : null;
        }
        assert(id, 'submitted job id was not saved');
    } finally {
        MessagePort.prototype.postMessage = original;
    }
    const job = await recoverJob(id);
    assert(((await job.result) as { total: number }).total === 1000, 'pending page unmount must preserve background work');
    // Initial item+done listeners share one recovery subscription owned by the app session.
    assert(subscriptions === 1, `unmounted page must not own private subscriptions: ${subscriptions}`);
    return { subscriptions, result: 1000 };
}
export async function pageRemount() {
    // 结果区是纯文本（不生成逐条元素），而且带打字机延迟，所以按**完整**条目
    // （" · <序号> " 带尾空格）数条数：数到 1000 就意味着最后一条也露完了。
    const itemsIn = (host: HTMLElement) =>
        [...(host.querySelector('[data-results]')?.textContent ?? '').matchAll(/ · (\d+) /g)].map((match) => Number(match[1]));
    const statusIn = (host: HTMLElement) => host.textContent?.match(/状态：\S+/)?.[0] ?? 'no-status';
    let subscriptions = 0;
    const original = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (message: any, ...rest: any[]) {
        if (message?.kind === 'task-subscribe' || message?.kind === 'task-resume') subscriptions++;
        return original.call(this, message, ...rest);
    };
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    try {
        flushSync(() => root.render(createElement(AutomationPage)));
        configurePage(host, 1000, '2');
        host.querySelector('button')!.click();
        const live = performance.now() + 2000;
        while (itemsIn(host).length < 2 && performance.now() < live) await sleep(20);
        const before = itemsIn(host).length;
        assert(before >= 2 && before < 1000, `page stream did not start: ${before} items, ${statusIn(host)}`);
        root.unmount();
        host.remove();
        await sleep(700); // the page is gone; the app-owned task keeps producing without it
        const back = document.createElement('div');
        document.body.append(back);
        const restored = createRoot(back);
        try {
            flushSync(() => restored.render(createElement(AutomationPage)));
            const atReturn = itemsIn(back).length;
            const subscribedAtReturn = subscriptions;
            const until = performance.now() + 5000;
            while (itemsIn(back).length < 1000 && performance.now() < until) await sleep(20);
            const after = itemsIn(back);
            assert(after.length === 1000, `page remount lost the stream: ${atReturn} -> ${after.length} (${statusIn(back)})`);
            assert(after[0] === 0 && after[999] === 999, `remount replayed a partial stream: ${after[0]} -> ${after[999]}`);
            assert(
                subscriptions === subscribedAtReturn,
                `page remount re-subscribed the same job: ${subscribedAtReturn} -> ${subscriptions}`,
            );
            return { before, atReturn, after: after.length, subscriptions };
        } finally {
            restored.unmount();
            back.remove();
        }
    } finally {
        MessagePort.prototype.postMessage = original;
    }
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
export function observationCount() {
    return observed?.count ?? 0;
}
export async function finishObserved() {
    assert(observed, 'observation missing');
    assert((await observed.job.result) === 70, 'closing another renderer must not cancel shared task');
    assert(observed.count > 0, 'remaining renderer keeps receiving');
    observed.off();
    return observed.count;
}
export async function load() {
    const ticks: number[] = [];
    let second = 0;
    let finished!: () => void;
    const done = new Promise<void>((r) => {
        finished = r;
    });
    const off = events.stream.tick((p) => ticks.push(p.at));
    const offSecond = events.stream.tick(() => second++);
    const offDone = events.stream.done(() => finished());
    const jobs = Array.from({ length: 140 }, () =>
        desktop.probe.sync(35).then(
            () => 'ok',
            (e) => e.code,
        ),
    );
    assert((await desktop.stream.start(30, 20)) === 'started', 'void start result');
    // Detached Promise does not occupy the worker execution slot.
    await desktop.stream.status();
    await done;
    offSecond();
    const secondBefore = second;
    await desktop.stream.start(3, 10);
    await sleep(100);
    off();
    offDone();
    const results = await Promise.all(jobs);
    assert(ticks.length === 33 && secondBefore === 30 && second === 30, 'subscription cleanup');
    assert(results.includes('QUEUE_FULL'), 'queue must reject excess');
    const gaps = ticks.slice(1, 30).map((at, i) => at - ticks[i]);
    return {
        tickCount: ticks.length,
        streamGapsMs: { min: Math.min(...gaps), max: Math.max(...gaps), mean: gaps.reduce((a, b) => a + b, 0) / gaps.length },
        queue: { accepted: results.filter((x) => x === 'ok').length, full: results.filter((x) => x === 'QUEUE_FULL').length },
    };
}
export async function workerCrash() {
    const failed = await desktop.probe.crash().then(
        () => false,
        (e) => e.code,
    );
    assert(failed === 'WORKER_EXIT', 'worker crash should reject');
    assert((await desktop.probe.echo(123)) === 123, 'worker replacement');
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
    assert((await restored.result) === 30, 'refresh must not cancel app-owned task');
    const after = await desktop.stream.status();
    assert(after === input.before + 1, 'refresh must not stop detached started work');
    let replay = 0;
    const off = events.stream.tick(() => replay++);
    await sleep(60);
    off();
    assert(replay === 0, 'disconnected events must not replay');
    return { before: input.before, after, replay, taskResult: 30 };
}
let crashResult: Promise<unknown>;
let lostJob: Awaited<ReturnType<typeof desktop.probe.stateProbe>>;
export async function beginUtilityCrash() {
    lostJob = await desktop.probe.stateProbe();
    crashResult = desktop.probe.wait(3000).then(
        () => 'unexpected-success',
        (e) => e.code,
    );
    return true;
}
export async function afterUtilityCrash() {
    assert((await crashResult) === 'DISCONNECTED', 'old utility request must fail');
    // Awaiting readiness, not retrying the previous business request.
    assert((await desktop.probe.echo(9)) === 9, 'utility recovery');
    const taskError = await lostJob.result.then(
        () => 'unexpected-success',
        (error) => error.code,
    );
    assert(taskError === 'JOB_PROCESS_LOST', `running task loss must be explicit: ${taskError}`);
    assert(lostJob.connection === 'failed' && lostJob.state !== 'succeeded', 'lost task cannot invent completion');
    return { ordinary: 'DISCONNECTED', task: taskError };
}
export async function queueTimeout(capacity: number) {
    for (let i = 0; i < capacity; i++) void desktop.probe.hang().catch(() => {});
    const start = Date.now();
    const code = await desktop.probe.echo(0).then(
        () => 'unexpected-success',
        (e) => e.code,
    );
    const elapsed = Date.now() - start;
    // 上限放宽到 60s：utility 在给 10 个 hang 任务逐个开 worker 时，事件循环会被拖住，
    // 定时器可能晚几秒才触发（机器负载高时实测 30s 的定时器在 39s 才回调）。
    // 这条测试要验证的是「不会提前成功/提前报错」，不是定时器精度。
    assert(code === 'QUEUE_TIMEOUT' && elapsed >= 30_000 && elapsed < 60_000, '30 second queue timeout');
    return { code, elapsed };
}
export async function beginShutdown() {
    void desktop.probe.hang().catch(() => {});
    return true;
}
