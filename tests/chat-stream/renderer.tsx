import { StrictMode, useEffect, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ChatWindow } from '../../src/features/chat/ui/chat-window.tsx';
import type { AgentEventDelivery } from '@centlu/agent-core';
import { createAgentEventSmoother } from '../../node_modules/@centlu/agent-core/src/buffer.ts';
import { ChatSession as EventSession } from '../../src/features/chat/model/session.ts';
import { RenderFixtureSession as ChatSession, renderFixture } from '../chat-fixture.ts';
import type { ChatState } from '../../src/features/chat/model/types.ts';
import { ChatMarkdown } from '../../src/features/chat/ui/chat-markdown.tsx';

function assert(value: unknown, label: string): asserts value {
    if (!value) throw new Error(label);
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean) {
    const deadline = performance.now() + 8000;
    while (!check()) {
        assert(performance.now() < deadline, 'Timed out');
        await wait(10);
    }
}

function sourceSession() {
    const chat = new EventSession(() => 0);
    const buffer = createAgentEventSmoother(chat.receive);
    return {
        getSnapshot: chat.getSnapshot,
        subscribe: chat.subscribe,
        receive: renderFixture(buffer.push, () => 0),
    };
}

export async function run() {
    await i18next.use(initReactI18next).init({ lng: 'zh', resources: {} });
    assert(!document.hidden, 'Fixture must permit animation frames');
    const samples: string[] = [];
    const root = createRoot(document.getElementById('root')!);
    const chat = sourceSession();
    function Probe() {
        const view = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
        const block = view.messages[0]?.blocks[0];
        const text = block?.type === 'text' ? block.text : '';
        useEffect(() => {
            samples.push(text);
        }, [text]);
        return <output data-status={view.status}>{text}</output>;
    }
    const show = () =>
        flushSync(() =>
            root.render(
                <StrictMode>
                    <Probe />
                </StrictMode>,
            ),
        );
    show();
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_start', message: { role: 'assistant', content: [] } });
    show();
    const answer = '这段中文文字应该逐步显示，不能整块弹出来。'.repeat(4);
    chat.receive({
        type: 'message_update',
        assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: answer },
    });
    show();
    await until(() => samples.some((sample) => sample.length > 0 && sample.length < answer.length));
    // Keep sending updates faster than one frame: these must not starve the loop.
    for (let i = 0; i < 20; i++) {
        chat.receive({
            type: 'message_update',
            assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: '继续' },
        });
        show();
        await wait(4);
    }
    assert(samples.filter(Boolean).length >= 3, 'Frequent deltas starved animation');
    const final = answer + '继续'.repeat(20);
    chat.receive({ type: 'done' });
    show();
    await wait(20);
    assert(document.querySelector('output')!.textContent!.length < final.length, 'Completion dumped queued text');
    await until(() => document.querySelector('output')?.textContent === final);
    await until(() => document.querySelector('output')?.dataset.status === 'complete');
    const count = samples.length;
    await wait(80);
    assert(samples.length === count, 'Animation continued after completion');
    const checks = [
        `Core stream with direct StrictMode rendering displayed ${count} progressive text samples without losing continuous deltas`,
        'Core held completion behind the text tail and stopped its timer',
    ];

    root.unmount();
    const actualRoot = createRoot(document.getElementById('root')!);
    const actual = sourceSession();
    function ActualChat() {
        return <ChatWindow state={useSyncExternalStore(actual.subscribe, actual.getSnapshot)} />;
    }
    const render = () => flushSync(() => actualRoot.render(<ActualChat />));
    render();
    actual.receive({ type: 'turn_start' });
    actual.receive({ type: 'message_start', message: { role: 'assistant', content: [] } });
    render();
    actual.receive({
        type: 'message_update',
        assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: answer },
    });
    render();
    const paragraphs = () => [...document.querySelectorAll('article p')].map((node) => node.textContent ?? '').join('');
    await until(() => paragraphs().length > 0 && paragraphs().length < answer.length);
    actual.receive({ type: 'done' });
    render();
    await wait(20);
    assert(!document.querySelector('[data-slot="chat-final-answer"]'), 'Final answer layout appeared before tail drained');
    await until(() => !!document.querySelector('[data-slot="chat-final-answer"]'));
    assert(document.querySelector('[data-slot="chat-final-answer"]')!.textContent!.includes(answer), 'Final answer lost text');
    checks.push('Actual ChatWindow progressively rendered Markdown and completed with the full final answer');

    actualRoot.unmount();
    const reopened = createRoot(document.getElementById('root')!);
    flushSync(() => reopened.render(<ChatWindow state={actual.getSnapshot()} />));
    assert(document.querySelector('[data-slot="chat-final-answer"]')!.textContent!.includes(answer), 'Reopened history replayed animation');
    reopened.unmount();
    checks.push('Reopening history immediately displayed the full answer');
    checks.push(await runTextFade());
    checks.push(runBurstReveal());
    checks.push(await runMultipleTurns());
    checks.push(await runIntermittentDeltas());
    checks.push(await runWorkerBursts());
    return checks;
}

async function runTextFade() {
    const root = createRoot(document.getElementById('root')!);
    const show = (text: string, streaming = true) => {
        flushSync(() => root.render(<ChatMarkdown text={text} streaming={streaming} />));
    };
    const paragraph = () => document.querySelector('p')!;
    const first = '流水';
    const second = '👩🏽‍💻一样';
    const third = '顺滑';
    try {
        show(first);
        const firstChunk = paragraph().firstElementChild!;
        const initialFades = firstChunk?.getAnimations({ subtree: true }) ?? [];
        assert(initialFades.length === 2, 'A two-character delta faded as a single chunk');
        await Promise.all(initialFades.map((fade) => fade.finished));

        show(first + second);
        const lastChunk = paragraph().lastElementChild!;
        const fades = lastChunk.getAnimations({ subtree: true });
        const characters = [...lastChunk.children];
        assert(characters.map((character) => character.textContent).join('|') === '👩🏽‍💻|一|样', 'The fade split a grapheme');
        assert(lastChunk.textContent === second && fades.length === characters.length, 'The appended characters did not fade individually');
        const delays = fades.map((fade) => fade.effect!.getTiming().delay);
        assert(delays.every((delay, index) => index === 0 || delay > delays[index - 1]), 'The appended characters faded in at the same time');
        assert(Number(getComputedStyle(characters[0]).opacity) < 1, 'The latest text started at full opacity');
        assert(paragraph().firstElementChild === firstChunk, 'Appending text replaced the earlier text');
        assert(firstChunk.getAnimations({ subtree: true }).length === 0, 'Earlier text faded again');

        show(first + second + third);
        assert(lastChunk.getAnimations({ subtree: true })[0] === fades[0], 'A new delta restarted the in-flight fade');
        assert(paragraph().textContent === first + second + third, 'The fade delayed inserting received text');

        for (let index = 1; index <= 32; index++) show(first + second + third.repeat(index));
        assert(paragraph().childElementCount <= 12, 'Streaming accumulated too many fade elements');
        show(first + second + third.repeat(32), false);
        assert(paragraph().textContent === first + second + third.repeat(32), 'Completion lost text');
        assert(paragraph().getAnimations({ subtree: true }).length === 0, 'Completed text still animates');
    } finally {
        root.unmount();
    }
    return 'Streaming characters fade in one after another without replaying earlier text';
}

function runBurstReveal() {
    const root = createRoot(document.getElementById('root')!);
    const show = (text: string, streaming = true) => {
        flushSync(() => root.render(<div style={{ width: 180 }}><ChatMarkdown text={text} streaming={streaming} /></div>));
    };
    const prefix = '第一行：';
    const opening = '这一段是刚刚整块收到的正文，应该从开头开始出现。'.repeat(2);
    const emphasis = '加粗内容也要一起渐显';
    const next = '换行之后继续显示新的正文，直到这一段的末尾。'.repeat(2);
    const code = 'lastPart';
    try {
        show(prefix);
        const paragraph = document.querySelector('p')!;
        const prior = paragraph.firstElementChild!;
        const priorFades = prior.getAnimations({ subtree: true });
        priorFades.forEach((fade) => fade.finish());

        const text = `${prefix}${opening}**${emphasis}**\n${next}\`${code}\``;
        show(text);
        const groups = [...paragraph.querySelectorAll('[data-stream-burst] > span')];
        const animations = groups.flatMap((group) => group.getAnimations());
        assert(groups.map((group) => group.textContent).join('') === opening + emphasis + next + code, 'The burst skipped part of the appended text');
        assert(groups[0].getBoundingClientRect().top < groups.at(-1)!.getBoundingClientRect().top, 'The burst did not wrap onto multiple lines');
        assert(paragraph.firstElementChild === prior && !prior.getAnimations({ subtree: true }).length, 'The burst replayed earlier text');
        assert(animations.length === groups.length, 'Some burst groups did not animate');
        const timings = animations.map((animation) => animation.effect!.getComputedTiming());
        assert(timings[0].delay === 0 && timings.at(-1)!.endTime === 30, 'The burst did not share a single 30ms timeline');
        assert(timings.every(({ delay }, index) => !index || delay > timings[index - 1].delay), 'The burst did not reveal in text order');
        assert(paragraph.textContent === prefix + opening + emphasis + next + code, 'The burst delayed inserting received text');
        for (const animation of animations) {
            animation.pause();
            animation.currentTime = 15;
        }
        assert(getComputedStyle(groups[0]).opacity === '1' && getComputedStyle(groups.at(-1)!).opacity === '0', 'The burst did not visibly progress across lines');

        show(text + '。');
        assert(groups.at(-1)!.getAnimations()[0] === animations.at(-1), 'Appending text restarted the burst');
        show(text + '。', false);
        assert(!paragraph.getAnimations({ subtree: true }).length, 'The completed burst still animates');
    } finally {
        root.unmount();
    }
    return 'A multiline Markdown burst revealed all new text in order on one 30ms timeline';
}

async function runWorkerBursts() {
    const root = createRoot(document.getElementById('root')!);
    const chat = sourceSession();
    const samples: { at: number; length: number }[] = [];
    function Stream() {
        const view = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
        const block = view.messages[0]?.blocks[0];
        const text = block?.type === 'text' ? block.text : '';
        useEffect(() => {
            if (text) samples.push({ at: performance.now(), length: text.length });
        }, [text]);
        return <ChatMarkdown text={text} streaming={view.status === 'running'} />;
    }
    flushSync(() => root.render(<Stream />));
    chat.receive({ type: 'turn_start' });
    // First three bursts from the real worker request, including the short lead-in.
    const packets = [[0, 54], [1485, 283], [3171, 240]];
    const started = performance.now();
    for (const [at, count] of packets) {
        const delay = at - (performance.now() - started);
        if (delay > 0) await wait(delay);
        chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: '连续输出'.repeat(count).slice(0, count) } });
    }
    await wait(1700);
    const gaps = samples.slice(1).flatMap((sample, index) => sample.at - started > 2000 ? [sample.at - samples[index].at] : []);
    assert(gaps.length > 80, 'Worker bursts did not produce enough continuous samples');
    assert(Math.max(...gaps) < 120, `Real worker bursts caused a ${Math.round(Math.max(...gaps))}ms stall`);
    chat.receive({ type: 'done' });
    await until(() => samples.at(-1)?.length === 577);
    root.unmount();
    return `Real worker burst timing remained continuous with a maximum ${Math.round(Math.max(...gaps))}ms character gap`;
}

async function runIntermittentDeltas() {
    const root = createRoot(document.getElementById('root')!);
    const chat = sourceSession();
    const samples: { time: number; text: string }[] = [];
    function Stream() {
        const target = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
        const view = target;
        const block = view.messages[0]?.blocks[0];
        const text = block?.type === 'text' ? block.text : '';
        useEffect(() => {
            if (text) samples.push({ time: performance.now(), text });
        }, [text]);
        return <ChatMarkdown text={text} streaming={view.status === 'running'} />;
    }
    flushSync(() => root.render(<Stream />));
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_start', message: { role: 'assistant', content: [] } });
    const answer =
        '- `await desktop.report.generate(...)`：等后台接纳任务，取得句柄，任务可能还在排队。\n- `await job.result`：等任务真正执行结束，包括业务清理。\n\n句柄还提供 `job.id`、`job.state`、`job.abort()`、快照和恢复。';
    for (let cursor = 8; cursor < answer.length + 8; cursor += 8) {
        chat.receive({
            type: 'message_update',
            assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: answer.slice(cursor - 8, cursor) },
        });
        await wait(240);
    }
    chat.receive({ type: 'done' });
    await until(() => samples.at(-1)?.text === answer);
    const gaps = samples.slice(1).map((sample, index) => sample.time - samples[index].time);
    const largestGap = Math.max(...gaps);
    assert(largestGap < 160, `Intermittent deltas caused a ${Math.round(largestGap)}ms typing stall`);
    assert(document.querySelectorAll('li').length === 2, 'Streaming list lost its items');
    assert(
        [...document.querySelectorAll('code')].some((code) => code.textContent === 'await job.result'),
        'Inline code lost content',
    );
    root.unmount();
    return `Intermittent 240ms deltas rendered lists and inline code with a maximum ${Math.round(largestGap)}ms character gap`;
}

async function runMultipleTurns() {
    const root = createRoot(document.getElementById('root')!);
    const chat = sourceSession();
    function LiveChat() {
        const state = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
        return <ChatWindow state={state} />;
    }
    flushSync(() =>
        root.render(
            <StrictMode>
                <LiveChat />
            </StrictMode>,
        ),
    );
    const answers = [
        '第一轮先说明检查计划，再去读取相关文件。每一轮都应该连续打字。',
        '第二轮解释刚刚发现的问题，再次调用工具检查，也不能整块闪现。',
        '第三轮给出最终回答，沿用同样的打字流效果。',
    ];
    // Source generation finishes immediately. Core must deliver every turn in order.
    chat.receive({ type: 'agent_start' });
    for (const [index, answer] of answers.entries()) {
        chat.receive({ type: 'turn_start' });
        chat.receive({ type: 'message_start', message: { role: 'assistant', content: [] } });
        const thinking = index === 1 ? '第二轮先分析刚才得到的结果。' : '';
        if (thinking)
            chat.receive({
                type: 'message_update',
                assistantMessageEvent: { type: 'thinking_delta', contentIndex: 0, delta: thinking },
            });
        chat.receive({
            type: 'message_update',
            assistantMessageEvent: { type: 'text_delta', contentIndex: thinking ? 1 : 0, delta: answer },
        });
        chat.receive({
            type: 'message_end',
            message: {
                role: 'assistant',
                content: [
                    ...(thinking ? [{ type: 'thinking' as const, thinking }] : []),
                    { type: 'text', text: answer },
                    ...(index < 2
                        ? [{ type: 'toolCall' as const, id: `call-${index}`, name: 'read_file', arguments: { path: `step-${index}.ts` } }]
                        : []),
                ],
            },
        });
        if (index < 2)
            chat.receive({
                type: 'tool_execution_end',
                toolCallId: `call-${index}`,
                result: { content: [{ type: 'text', text: '工具结果' }] },
            });
        chat.receive({ type: 'turn_end' });
    }
    chat.receive({ type: 'done' });
    const samples = answers.map(() => new Set<string>());
    const deadline = performance.now() + 10000;
    const thoughtSamples = new Set<string>();
    while (!document.querySelector('[data-slot="chat-final-answer"]')) {
        assert(performance.now() < deadline, 'Multi-turn stream did not finish');
        for (const [index, answer] of answers.entries()) {
            const article = document.querySelector(`article[data-turn="${index + 1}"]`);
            const shown = [...(article?.querySelectorAll('p') ?? [])].map((node) => node.textContent ?? '').join('');
            if (shown.length > 0 && shown.length < answer.length) samples[index].add(shown);
            if (shown !== answer) {
                assert(
                    !document.querySelector(`article[data-turn="${index + 2}"] p`),
                    `Turn ${index + 2} pushed turn ${index + 1} out before it finished`,
                );
            }
        }
        const thinking = document.querySelector('article[data-turn="2"] [data-content="text"]');
        if (thinking) {
            if (thinking.getAttribute('aria-busy') === 'true')
                assert(thinking.querySelector('[role="region"]')?.getAttribute('aria-hidden') === 'false', 'Live thinking was collapsed');
            const thought = thinking.querySelector('.whitespace-pre-wrap')?.textContent ?? '';
            if (thought.length > 0 && thought.length < '第二轮先分析刚才得到的结果。'.length) thoughtSamples.add(thought);
        }
        await new Promise(requestAnimationFrame);
    }
    for (const [index, seen] of samples.entries())
        assert(seen.size > 5, `Turn ${index + 1} had only ${seen.size} incremental text samples`);
    assert(thoughtSamples.size > 3, 'Expanded intermediate thinking did not stream');
    assert(document.querySelector('[data-slot="chat-final-answer"]')!.textContent!.includes(answers[2]), 'Final answer lost content');
    root.unmount();
    return `Every turn typed progressively (${samples.map((seen) => seen.size).join('/')} samples) and expanded thinking streamed`;
}

export async function runThinkingDisclosure() {
    await i18next.use(initReactI18next).init({ lng: 'zh', resources: {} });
    const root = createRoot(document.getElementById('root')!);
    const chat = new ChatSession(() => 0);
    const show = () => flushSync(() => root.render(<ChatWindow state={chat.getSnapshot()} />));
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'thinking_delta', contentIndex: 0, delta: '第一行\n第二行\n最新思考' } });
    show();
    const thinking = document.querySelector<HTMLElement>('[data-content="text"]')!;
    const region = thinking.querySelector<HTMLElement>('[role="region"]')!;
    const viewport = region.firstElementChild as HTMLElement;
    const row = thinking.querySelector<HTMLElement>('[role="listitem"] > div')!;
    assert(region.getAttribute('aria-hidden') === 'false', 'Thinking should be visible without clicking');
    await until(() => Math.abs(region.getBoundingClientRect().height - parseFloat(getComputedStyle(row).lineHeight)) < 1);
    assert(Math.abs(viewport.getBoundingClientRect().height - parseFloat(getComputedStyle(row).lineHeight)) < 1, 'Live thinking viewport exceeded one text line');
    await wait(450);
    const text = thinking.querySelector('.whitespace-pre-wrap')!;
    const range = document.createRange();
    range.selectNodeContents(text);
    const lastLine = [...range.getClientRects()].at(-1)!;
    const bounds = viewport.getBoundingClientRect();
    assert(lastLine.top >= bounds.top - 1 && lastLine.bottom <= bounds.bottom + 1, 'Latest thinking line was clipped');
    chat.receive({ type: 'message_end', message: { role: 'assistant', content: [{ type: 'thinking', thinking: '第一行\n第二行\n最新思考' }] } });
    show();
    assert(region.getAttribute('aria-hidden') === 'true', 'Thinking did not collapse when its block ended');
    await until(() => region.getBoundingClientRect().height < 1);
    const trigger = thinking.querySelector<HTMLButtonElement>('button')!;
    flushSync(() => trigger.click());
    assert(trigger.getAttribute('aria-expanded') === 'true', 'Completed thinking could not reopen');
    await until(() => region.getBoundingClientRect().height > 40);
    assert(text.textContent === '第一行\n第二行\n最新思考', 'Reopened thinking lost content');
    root.unmount();
    return 'Live thinking showed the latest line in one line of height, collapsed on message.ended, and reopened for review';
}

export async function runImmediate(mode: 'hidden' | 'reduced') {
    if (mode === 'hidden') Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    assert(mode === 'hidden' ? document.hidden : matchMedia('(prefers-reduced-motion: reduce)').matches, `Missing ${mode} environment`);
    const root = createRoot(document.getElementById('root')!);
    const chat = new ChatSession(() => 0);
    function Probe({ state }: { state: ChatState }) {
        const view = state;
        const block = view.messages[0]?.blocks[0];
        return <output>{block?.type === 'text' ? block.text : ''}</output>;
    }
    const show = () => flushSync(() => root.render(<Probe state={chat.getSnapshot()} />));
    show();
    chat.receive({ type: 'turn_start' });
    show();
    const text = 'core 已发来的正文直接显示，不再经过前端打字队列。'.repeat(10);
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: text } });
    show();
    await wait(30);
    assert(document.querySelector('output')!.textContent === text, `${mode} environment kept a playback backlog`);
    flushSync(() => root.render(<ChatMarkdown text="正文：" streaming />));
    flushSync(() => root.render(<ChatMarkdown text={'正文：' + text} streaming />));
    const paragraph = document.querySelector('p')!;
    assert(paragraph.textContent === '正文：' + text, `${mode} environment kept a Markdown playback backlog`);
    assert(paragraph.getAnimations({ subtree: true }).length === 0, `${mode} environment animated streamed Markdown`);
    root.unmount();
    return `${mode} environment displayed received text immediately without a second buffer`;
}

/** Manual replay of a real worker recording, preserving its packet timing and Markdown. */
export async function replayRecording(recording: { at: number; event: AgentEventDelivery }[]) {
    await i18next.use(initReactI18next).init({ lng: 'zh', resources: {} });
    const root = createRoot(document.getElementById('root')!);
    const chat = new EventSession(() => 0);
    function LiveChat() {
        return <ChatWindow state={useSyncExternalStore(chat.subscribe, chat.getSnapshot)} />;
    }
    flushSync(() => root.render(<LiveChat />));
    const start = performance.now();
    const samples: { at: number; key: string; length: number }[] = [];
    const frames: number[] = [];
    const lengths = new Map<string, number>();
    let lastFrame = start;
    let frame: number;
    const sample = (now: number) => {
        frames.push(now - lastFrame);
        lastFrame = now;
        for (const article of document.querySelectorAll<HTMLElement>('article[data-from="assistant"]')) {
            const surfaces = [...article.querySelectorAll<HTMLElement>('[data-state] > [aria-live="polite"]')]
                .filter((surface) => {
                    const ancestor = surface.parentElement?.closest('[aria-live="polite"]');
                    return !ancestor || !article.contains(ancestor);
                });
            surfaces.forEach((surface, index) => {
                const key = `${article.dataset.turn}:${index}`;
                const length = surface.textContent?.length ?? 0;
                if (length > 0 && length !== lengths.get(key)) samples.push({ at: now - start, key, length });
                lengths.set(key, length);
            });
        }
        frame = requestAnimationFrame(sample);
    };
    frame = requestAnimationFrame(sample);
    for (const entry of recording) {
        const delay = entry.at - (performance.now() - start);
        if (delay > 0) await wait(delay);
        chat.receive(entry.event);
    }
    const deadline = performance.now() + 12000;
    while (!document.querySelector('[data-slot="chat-final-answer"]') && performance.now() < deadline) await wait(16);
    cancelAnimationFrame(frame);
    assert(samples.length > 0, 'Recording replay did not observe any text changes');
    const last = new Map<string, number>();
    const gaps = samples.flatMap((sample) => {
        const previous = last.get(sample.key);
        last.set(sample.key, sample.at);
        return previous === undefined ? [] : [sample.at - previous];
    });
    const percentile = (values: number[], quantile: number) => [...values].sort((a, b) => a - b)[Math.floor(values.length * quantile)] ?? 0;
    const result = {
        duration: performance.now() - start,
        samples,
        gaps: { p50: percentile(gaps, 0.5), p95: percentile(gaps, 0.95), max: Math.max(...gaps), over200ms: gaps.filter((gap) => gap > 200).length },
        frames: { p95: percentile(frames, 0.95), max: Math.max(...frames), over50ms: frames.filter((gap) => gap > 50).length },
        complete: !!document.querySelector('[data-slot="chat-final-answer"]'),
    };
    root.unmount();
    return result;
}
