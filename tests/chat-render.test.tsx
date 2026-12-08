// @ts-ignore
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { createHistoryState } from '../src/features/chat/model/history.ts';
import { startChatRun } from '../src/features/chat/model/events.ts';
import { ChatSession as AgentEventSession } from '../src/features/chat/model/session.ts';
import { composeUserPrompt } from '../src/features/chat/model/user-prompt.ts';
import { resources } from '../src/shared/lib/i18n/messages.ts';
import { RenderFixtureSession as ChatSession, type FixtureContent as ChatContent, eventFactory, textPart } from './chat-fixture.ts';

// Renderer modules inspect preload availability at import time; no preload in this test.
Object.defineProperty(globalThis, 'window', { value: new EventTarget(), configurable: true });
await i18next.use(initReactI18next).init({ lng: 'zh', resources: {} });
const { ChatWindow } = await import('../src/features/chat/ui/chat-window.tsx');
const { ChatInput } = await import('../src/features/chat/ui/chat-input.tsx');
const { PromptInput } = await import('../src/shared/ui/agents/prompt-input.tsx');
const { ThinkingLevelLabel, thinkingLevelTextClass, thinkingLevelSliderClass } = await import(
    '../src/shared/ui/agents/thinking-level-label.tsx'
);
const { AttachmentUpload } = await import('../src/shared/ui/motion/attachment-upload.tsx');

test('standard thinking levels stay in Chinese in every app language', () => {
    const common = resources.en.translation.common as Record<string, string>;
    expect(common.thinkingLow).toBe('轻度');
    expect(common.thinkingMedium).toBe('中');
    expect(common.thinkingHigh).toBe('高');
    expect(common.thinkingExtraHigh).toBe('极高');
});

test('thinking levels use the requested accents without badges', () => {
    const markup = renderToStaticMarkup(
        <div>
            <ThinkingLevelLabel level="none">None</ThinkingLevelLabel>
            <ThinkingLevelLabel level="low">Low</ThinkingLevelLabel>
            <ThinkingLevelLabel level="medium">Medium</ThinkingLevelLabel>
            <ThinkingLevelLabel level="high">High</ThinkingLevelLabel>
            <ThinkingLevelLabel level="xHigh">Extra high</ThinkingLevelLabel>
            <ThinkingLevelLabel level="max">Max</ThinkingLevelLabel>
            <ThinkingLevelLabel level="ultra">Ultra</ThinkingLevelLabel>
        </div>,
    );
    expect(markup).toContain('data-thinking-level="none"');
    expect(markup).toContain('text-[#737982]');
    expect(markup).toContain('data-thinking-level="low"');
    expect(markup).toContain('dark:text-[#bbc1ca]');
    expect(markup).toContain('data-thinking-level="medium"');
    expect(markup).toContain('data-thinking-level="high"');
    expect(markup).toContain('data-thinking-level="xHigh"');
    expect(markup).toContain('data-thinking-level="ultra"');
    expect(markup).toContain('data-thinking-level="max"');
    expect(markup).toContain('text-[#339cff]');
    expect(markup).toContain('tft-gold');
    expect(markup).toContain('tft-red');
    expect(markup).toContain('tft-diamond');
    expect(markup).not.toContain('#fff');
    expect(markup).not.toContain('border-');
    expect(markup).not.toContain('bg-amber-500/10');
    expect(markup).not.toContain('Sparkles');
    for (const level of ['none', 'low', 'medium'] as const) {
        expect(thinkingLevelTextClass(level)).toBe('text-[#737982] dark:text-[#bbc1ca]');
    }
    expect(thinkingLevelTextClass('high')).toBe('text-[#339cff]');
    expect(thinkingLevelTextClass('xHigh')).toBe('tft-gold');
    expect(thinkingLevelTextClass('max')).toBe('tft-red');
    expect(thinkingLevelTextClass('ultra')).toBe('tft-diamond');
    expect(thinkingLevelSliderClass('none')).toBe('thinking-slider-neutral');
    expect(thinkingLevelSliderClass('high')).toBe('thinking-slider-high');
    expect(thinkingLevelSliderClass('xHigh')).toBe('thinking-slider-gold');
    expect(thinkingLevelSliderClass('max')).toBe('thinking-slider-red');
    expect(thinkingLevelSliderClass('ultra')).toBe('thinking-slider-ultra');
});

test('the composer meter prefers context tokens and falls back to the reported total', () => {
    const chatMessages = resources['zh-CN'].translation.chat as Record<string, unknown>;
    i18next.addResourceBundle('zh', 'translation', { chat: chatMessages });
    const usage = {
        input: 182,
        output: 40,
        cacheRead: 8576,
        cacheWrite: 0,
        totalTokens: 8798,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    };
    const markup = renderToStaticMarkup(<ChatInput onSend={() => {}} usage={usage} contextWindow={450000} />);
    expect(markup).toContain('aria-label="当前上下文用量 8,798 / 450,000 token（2%）"');
    const compacted = renderToStaticMarkup(<ChatInput onSend={() => {}} usage={{ ...usage, contextTokens: 8172 }} contextWindow={25000} />);
    expect(compacted).toContain('aria-label="当前上下文用量 8,172 / 25,000 token（33%）"');
    const withoutUsage = renderToStaticMarkup(<ChatInput onSend={() => {}} contextWindow={450000} />);
    expect(withoutUsage).not.toContain('当前上下文用量');
    expect(withoutUsage).toContain('— · 缓存 —');
    expect(withoutUsage).toContain('--%');
    expect(markup).toContain('8.8K · 缓存 98%');
    expect(markup).toContain('98%');
});

test('a cancelled run without text shows the pause marker while failed runs show their error', () => {
    const event = eventFactory();
    const runId = 'stopped-run';
    const started = event({ type: 'run.started', runId, payload: null });
    const cancelled = event({ type: 'run.ended', runId, payload: { status: 'cancelled', error: { message: 'Interrupted by user' } } });
    const session = new AgentEventSession();
    session.receive(started);
    session.receive(cancelled);

    for (const state of [session.getSnapshot(), createHistoryState([started, cancelled])]) {
        const markup = renderToStaticMarkup(<ChatWindow state={state} />);
        expect(markup).toMatch(/data-slot="chat-run-pause"[\s\S]*?role="status"[\s\S]*?已暂停/);
        expect(markup).not.toContain('Interrupted by user');
        expect(markup).not.toContain('data-navigation-label');
    }

    const failed = event({ type: 'run.ended', runId, payload: { status: 'failed', error: { message: 'Model unavailable' } } });
    const failure = renderToStaticMarkup(<ChatWindow state={createHistoryState([started, failed])} />);
    expect(failure).toContain('Model unavailable');
    expect(failure).not.toContain('data-slot="chat-run-pause"');
});

test('tool completion updates the tool record without rendering its image payload', () => {
    const event = eventFactory();
    const runId = 'diagram-run';
    const toolCallId = 'diagram';
    const image = { type: 'image', mimeType: 'image/webp', data: 'd2VicA==' };
    const events = [
        event({ type: 'run.started', runId, payload: null }),
        event({ type: 'tool.call.ready', runId, payload: { toolCallId, messageId: 'tool-owner', toolName: 'eval' } }),
        event({ type: 'tool.execution.ended', runId, payload: { toolCallId, status: 'succeeded', result: { content: [image] } } }),
        event({ type: 'message.ended', runId, payload: { messageId: 'answer', role: 'assistant', content: [textPart('画好了')] } }),
    ];
    const session = new AgentEventSession();
    events.forEach(session.receive);
    const live = renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />);
    const restored = renderToStaticMarkup(
        <ChatWindow state={createHistoryState([...events, event({ type: 'run.ended', runId, payload: { status: 'succeeded' } })])} />,
    );

    for (const markup of [live, restored]) {
        expect(markup).toContain('data-state="success"');
        expect(markup).toContain('画好了');
        expect(markup).not.toContain('<img');
        expect(markup).not.toContain(image.data);
    }
    expect(restored).toMatch(/data-slot="chat-run-history"[\s\S]*?aria-expanded="false"/);
});

test('history without a run end keeps the execution record without inventing a duration', () => {
    const event = eventFactory();
    const runId = 'unfinished-history';
    const turnId = 'unfinished-turn';
    const started = event({ type: 'run.started', runId, payload: null }, undefined, 1000);
    const turn = event({ type: 'turn.started', runId, payload: { turnId } }, turnId, 2000);
    const thinking = event(
        {
            type: 'message.ended',
            runId,
            payload: {
                role: 'assistant',
                messageId: 'thinking',
                content: [{ kind: 'thinking_summary', partIndex: 0, text: '尚未完成的思考' }],
            },
        },
        turnId,
        3000,
    );
    const history = createHistoryState([started, turn, thinking]);
    expect(history.runs[0]?.status).toBe('cancelled');
    expect(history.runs[0]?.endedAt).toBeUndefined();
    const markup = renderToStaticMarkup(<ChatWindow state={history} />);
    expect(markup).toContain('执行记录');
    expect(markup).toContain('尚未完成的思考');
    expect(markup).not.toContain('用时');

    const ended = event({ type: 'run.ended', runId, payload: { status: 'cancelled' } }, turnId, 6000);
    const finished = renderToStaticMarkup(<ChatWindow state={createHistoryState([started, turn, thinking, ended])} />);
    expect(finished).toContain('用时 5秒');
});

test.each(['cancelled', 'failed'] as const)('shares one execution record when resuming a %s run', (status) => {
    const event = eventFactory();
    const stopped = 'stopped';
    const next = 'next';
    const firstRun = [
        event({ type: 'run.started', runId: stopped, payload: null }, undefined, 1_000),
        event({
            type: 'message.ended',
            runId: stopped,
            payload: { role: 'user', messageId: 'question', content: [textPart('用 Canvas 画呢')] },
        }),
        event({ type: 'tool.call.ready', runId: stopped, payload: { messageId: 'work', toolCallId: 'inspect', toolName: 'inspect' } }),
        event({
            type: 'message.ended',
            runId: stopped,
            payload: {
                role: 'assistant',
                messageId: 'work',
                content: [
                    { kind: 'thinking_summary', partIndex: 0, text: '前一次思考' },
                    { kind: 'tool_call', partIndex: 1, toolCallId: 'inspect' },
                ],
            },
        }),
        event({ type: 'run.ended', runId: stopped, payload: { status } }, undefined, 419_000),
    ];
    const nextStart = { ...event({ type: 'run.started', runId: next, payload: null }, undefined, 500_000), resumed: true };
    const thinking = event({
        type: 'message.delta',
        runId: next,
        payload: {
            messageId: 'answer',
            kind: 'thinking_summary',
            partIndex: 0,
            delta: '接着思考',
        },
    });
    const nextTool = [
        event({ type: 'tool.call.ready', runId: next, payload: { messageId: 'answer', toolCallId: 'render', toolName: 'render_canvas' } }),
        event({ type: 'tool.execution.started', runId: next, payload: { toolCallId: 'render', toolName: 'render_canvas' } }),
    ];
    const nextRun = [
        nextStart,
        ...nextTool,
        event({ type: 'tool.execution.ended', runId: next, payload: { toolCallId: 'render', status: 'succeeded' } }),
        event({
            type: 'message.ended',
            runId: next,
            payload: {
                role: 'assistant',
                messageId: 'answer',
                content: [
                    { kind: 'thinking_summary', partIndex: 0, text: '接着思考' },
                    { kind: 'tool_call', partIndex: 1, toolCallId: 'render' },
                    textPart('Canvas 已重绘', 2),
                ],
            },
        }),
        event({ type: 'run.ended', runId: next, payload: { status: 'succeeded' } }, undefined, 539_000),
    ];
    const session = new AgentEventSession();
    const render = () => renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />);
    firstRun.forEach(session.receive);
    if (status === 'cancelled') {
        const paused = render();
        expect(paused).toContain('用时 6分 58秒');
        expect(paused).toMatch(/aria-hidden="true"[\s\S]*?前一次思考[\s\S]*?data-slot="chat-run-pause"[\s\S]*?role="status"[\s\S]*?已暂停/);
    }
    session.receive(nextStart);
    const expectSharedProgress = (label: string) => {
        const running = render();
        const loading = running.indexOf('data-slot="chat-run-loading"');
        expect(running.match(/data-slot="chat-run-loading"/g)).toHaveLength(1);
        expect(running).toContain('sticky top-0');
        expect(running).toContain(`aria-label="${label}"`);
        expect(running.indexOf('前一次思考')).toBeGreaterThan(loading);
        expect(running.indexOf('inspect')).toBeGreaterThan(loading);
        expect(running).not.toContain('用时 ');
        expect(running).not.toContain('data-slot="chat-run-history"');
    };
    expectSharedProgress('准备中');
    session.receive(thinking);
    expectSharedProgress('思考中');
    if (status === 'cancelled') {
        const resumed = render();
        expect(resumed).toMatch(/aria-hidden="false"[\s\S]*?前一次思考[\s\S]*?data-slot="chat-run-pause"[\s\S]*?已暂停[\s\S]*?接着思考/);
    }
    nextTool.forEach(session.receive);
    expectSharedProgress('正在调用 render_canvas');
    nextRun.slice(1 + nextTool.length).forEach(session.receive);

    for (const markup of [render(), renderToStaticMarkup(<ChatWindow state={createHistoryState([...firstRun, ...nextRun])} />)]) {
        expect(markup.match(/用时 [^<]+/g)).toEqual(['用时 7分 37秒']);
        expect(markup.match(/data-slot="chat-exchange"/g)).toHaveLength(1);
        expect(markup).toContain('data-navigation-label="用 Canvas 画呢"');
        expect(markup).toContain('data-navigation-description="Canvas 已重绘"');
        const finalAnswer = markup.indexOf('data-slot="chat-final-answer"');
        expect(finalAnswer).toBeGreaterThan(markup.indexOf('前一次思考'));
        expect(markup.slice(0, finalAnswer)).toContain('inspect');
        expect(markup.slice(finalAnswer)).toContain('Canvas 已重绘');
        if (status === 'cancelled') {
            const history = markup.slice(markup.indexOf('data-slot="chat-run-history"'), finalAnswer);
            expect(history).toMatch(/aria-hidden="true"[\s\S]*?前一次思考[\s\S]*?data-slot="chat-run-pause"[\s\S]*?已暂停[\s\S]*?接着思考/);
            expect(markup.match(/data-slot="chat-run-pause"/g)).toHaveLength(1);
        }
    }
});

test.each([false, true])('new input gets a new exchange after a run without text (compaction: %s)', (compacted) => {
    const event = eventFactory();
    const previous = 'previous';
    const next = 'next';
    const compaction = { compactionId: 'compact', trigger: 'automatic' } as const;
    const firstRun = [
        event({ type: 'run.started', runId: previous, payload: null }, undefined, 1_000),
        event({
            type: 'message.ended',
            runId: previous,
            payload: { role: 'user', messageId: 'question', content: [textPart('idworker')] },
        }),
        event({
            type: 'tool.call.ready',
            runId: previous,
            payload: { toolCallId: 'old-read', messageId: 'work', toolName: 'read_before' },
        }),
        event({ type: 'tool.execution.ended', runId: previous, payload: { toolCallId: 'old-read', status: 'succeeded' } }),
        ...(compacted
            ? [
                  event({ type: 'context.compaction.started', runId: previous, payload: compaction }),
                  event({ type: 'context.compaction.ended', runId: previous, payload: { ...compaction, status: 'succeeded' } }),
              ]
            : []),
        event({ type: 'run.ended', runId: previous, payload: { status: 'cancelled' } }, undefined, 6_000),
    ];
    const secondRun = [
        event({ type: 'run.started', runId: next, payload: null }, undefined, 9_000),
        event({ type: 'message.ended', runId: next, payload: { role: 'user', messageId: 'hi', content: [textPart('hi')] } }),
        event({ type: 'tool.call.ready', runId: next, payload: { toolCallId: 'new-read', messageId: 'work', toolName: 'read_after' } }),
        event({ type: 'run.ended', runId: next, payload: { status: 'succeeded' } }, undefined, 11_000),
    ];
    const session = new AgentEventSession();
    firstRun.forEach(session.receive);
    const pending = startChatRun(session.getSnapshot(), 'pending', 9_000, { prompt: 'hi' });
    session.receive(secondRun[0]);
    const beforeUserEvent = session.getSnapshot();
    secondRun.slice(1, -1).forEach(session.receive);
    for (const state of [pending, beforeUserEvent, session.getSnapshot(), createHistoryState([...firstRun, ...secondRun])]) {
        const exchanges = renderToStaticMarkup(<ChatWindow state={state} />)
            .split('data-slot="chat-exchange"')
            .slice(1);
        expect(exchanges).toHaveLength(2);
        const [prior, current] = exchanges;
        expect(prior).toMatch(/data-navigation-label="idworker"[\s\S]*?用时 5秒[\s\S]*?read_before/);
        expect(prior.includes('已压缩上下文')).toBe(compacted);
        expect(prior).not.toContain('data-slot="chat-run-loading"');
        if (state !== beforeUserEvent) expect(current).toContain('data-navigation-label="hi"');
        expect(current).not.toMatch(/read_before|chat-compaction/);
        expect(current).toContain(state.status === 'running' ? 'data-slot="chat-run-loading"' : '用时 2秒');
    }
});

test('each user input inside one run gets its own message block', () => {
    const event = eventFactory();
    const runId = 'run';
    const firstTurn = 'first-turn';
    const secondTurn = 'second-turn';
    const session = new AgentEventSession();
    const events = [
        event({ type: 'run.started', runId, payload: null }),
        event({ type: 'turn.started', runId, payload: { turnId: firstTurn } }, firstTurn),
        event(
            { type: 'message.ended', runId, payload: { role: 'user', messageId: 'question', content: [textPart('这是个什么项目')] } },
            firstTurn,
        ),
        event(
            {
                type: 'message.ended',
                runId,
                payload: {
                    role: 'assistant',
                    messageId: 'answer',
                    content: [{ kind: 'thinking_summary', partIndex: 0, text: '先检查模块' }, textPart('项目说明', 1)],
                },
            },
            firstTurn,
        ),
        event({ type: 'turn.ended', runId, payload: { turnId: firstTurn, status: 'succeeded' } }, firstTurn),
        event({ type: 'message.ended', runId, payload: { role: 'user', messageId: 'stop', content: [textPart('停止')] } }, secondTurn),
        event({ type: 'turn.started', runId, payload: { turnId: secondTurn } }, secondTurn),
        event(
            {
                type: 'message.ended',
                runId,
                payload: {
                    role: 'assistant',
                    messageId: 'stop-answer',
                    content: [{ kind: 'thinking_summary', partIndex: 0, text: '确认停止' }, textPart('已经停止', 1)],
                },
            },
            secondTurn,
        ),
    ];
    events.forEach(session.receive);

    const markup = renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />);
    const [exchange] = markup.split('data-slot="chat-exchange"').slice(1);
    expect(exchange).toContain('data-navigation-label="这是个什么项目"');
    expect(exchange).not.toContain('data-navigation-label="停止"');
    expect(exchange).toContain('data-slot="chat-run-loading"');
    const content = exchange.replace(/data-navigation-(?:label|description)="[^"]*"/g, '');
    expect(content.indexOf('项目说明')).toBeLessThan(content.indexOf('停止'));
    expect(content.indexOf('停止')).toBeLessThan(content.indexOf('已经停止'));
    expect(content.match(/用时/g)).toHaveLength(1);

    const history = createHistoryState([
        ...events,
        event({ type: 'turn.ended', runId, payload: { turnId: secondTurn, status: 'succeeded' } }, secondTurn),
        event({ type: 'run.ended', runId, payload: { status: 'succeeded' } }),
    ]);
    const settled = renderToStaticMarkup(<ChatWindow state={history} />)
        .split('data-slot="chat-exchange"')
        .slice(1);
    expect(settled).toHaveLength(1);
    expect(settled[0]).toContain('data-navigation-label="这是个什么项目"');
    const settledContent = settled[0].replace(/data-navigation-(?:label|description)="[^"]*"/g, '');
    expect(settledContent.indexOf('项目说明')).toBeLessThan(settledContent.indexOf('停止'));
    expect(settledContent.indexOf('停止')).toBeLessThan(settledContent.indexOf('已经停止'));
    expect(settledContent.match(/用时/g)).toHaveLength(2);
});

test('consecutive resumed runs share pause history until an assistant answer closes the group', () => {
    const event = eventFactory();
    const history = ['first', 'second', 'third', 'answered', 'later'].flatMap((runId, index) => {
        const startedAt = index * 10_000;
        const content =
            index < 3
                ? [{ kind: 'thinking_summary' as const, partIndex: 0, text: `思考 ${runId}` }, textPart(' ', 1)]
                : [textPart(`回答 ${runId}`)];
        return [
            { ...event({ type: 'run.started', runId, payload: null }, undefined, startedAt), resumed: index > 0 },
            event({ type: 'message.ended', runId, payload: { role: 'assistant', messageId: runId, content } }),
            event(
                { type: 'run.ended', runId, payload: { status: index === 1 || index === 2 ? 'cancelled' : 'succeeded' } },
                undefined,
                startedAt + 1_000,
            ),
        ];
    });
    const session = new AgentEventSession();
    history.forEach(session.receive);
    for (const state of [session.getSnapshot(), createHistoryState(history)]) {
        const markup = renderToStaticMarkup(<ChatWindow state={state} />);
        const exchanges = markup.split('data-slot="chat-exchange"').slice(1);
        expect(exchanges).toHaveLength(2);
        const [answered, later] = exchanges;
        expect(answered).toContain('用时 4秒');
        expect(answered).toContain('回答 answered');
        const folded = answered.slice(
            answered.indexOf('aria-hidden="true"', answered.indexOf('aria-controls=')),
            answered.indexOf('data-slot="chat-final-answer"'),
        );
        expect(folded.split('data-slot="chat-run-pause"')).toHaveLength(3);
        expect(later).not.toContain('用时 ');
        expect(later).toContain('回答 later');
        expect(later).not.toContain('data-slot="chat-run-pause"');
    }
});

test('history shows one compaction badge after the execution record even if the last attempt never ended', () => {
    const event = eventFactory();
    const history = ['first', 'second', 'third'].flatMap((runId) => {
        const shake = { compactionId: `${runId}-shake`, trigger: 'automatic', strategy: 'shake' } as const;
        const full = { compactionId: `${runId}-full`, trigger: 'automatic', strategy: 'context-full' } as const;
        return [
            event({ type: 'run.started', runId, payload: null }),
            event({ type: 'message.ended', runId, payload: { role: 'user', messageId: runId, content: [textPart(runId)] } }),
            event({ type: 'tool.call.ready', runId, payload: { toolCallId: 'read', messageId: 'work', toolName: 'read' } }),
            event({ type: 'tool.execution.ended', runId, payload: { toolCallId: 'read', status: 'succeeded' } }),
            event({ type: 'context.compaction.started', runId, payload: shake }),
            event({
                type: 'context.compaction.ended',
                runId,
                payload: {
                    ...shake,
                    status: 'skipped',
                    error: { message: 'Auto-shake found nothing eligible to drop; trying the next preferred compaction method.' },
                },
            }),
            event({ type: 'context.compaction.started', runId, payload: full }),
            ...(runId === 'third'
                ? []
                : [
                      event({ type: 'context.compaction.ended', runId, payload: { ...full, status: 'succeeded' } }),
                      event({
                          type: 'message.ended',
                          runId,
                          payload: { role: 'assistant', messageId: 'answer', content: [textPart('完成')] },
                      }),
                      event({ type: 'run.ended', runId, payload: { status: 'succeeded' } }),
                  ]),
        ];
    });
    const markup = renderToStaticMarkup(<ChatWindow state={createHistoryState(history)} />);
    const exchanges = markup.split('data-slot="chat-exchange"').slice(1);
    expect(exchanges).toHaveLength(3);
    for (const exchange of exchanges.slice(0, 2)) {
        expect(exchange.match(/data-slot="chat-compaction"/g)).toHaveLength(1);
        expect(exchange.match(/class="h-px flex-1 bg-border\/70"/g)).toHaveLength(2);
        expect(exchange).toMatch(/data-badge-label="true"[^>]*>已压缩上下文<\/span>/);
        expect(exchange).toMatch(/用时 [\s\S]*?>read<\/[\s\S]*?data-slot="chat-compaction"/);
        expect(exchange).not.toContain('已跳过上下文压缩');
    }
    expect(exchanges[2].match(/data-slot="chat-compaction"/g)).toHaveLength(1);
    expect(exchanges[2]).not.toContain('已跳过上下文压缩');
    expect(exchanges[2]).toContain('上下文压缩未记录结果');
    expect(markup).toContain('运行未记录结束');
    expect(markup).not.toContain('data-slot="chat-compaction-progress"');
});

test.each(['failed', 'skipped'] as const)('automatic strategy fallbacks keep one live badge when the final strategy is %s', (status) => {
    const event = eventFactory();
    const runId = 'fallback-chain';
    const start = event({ type: 'run.started', runId, payload: null });
    const tool = [
        event({ type: 'tool.call.ready', runId, payload: { toolCallId: 'read', messageId: 'work', toolName: 'read' } }),
        event({ type: 'tool.execution.ended', runId, payload: { toolCallId: 'read', status: 'succeeded' } }),
    ];
    const strategies = [
        { strategy: 'snapcompact', status: 'failed' },
        { strategy: 'handoff', status: 'failed' },
        { strategy: 'shake', status: 'skipped' },
    ] as const;
    const fallbacks = strategies.flatMap(({ strategy, status }) => {
        const payload = { compactionId: strategy, trigger: 'automatic', strategy } as const;
        return [
            event({ type: 'context.compaction.started', runId, payload: { ...payload, reason: 'incomplete' } }),
            event({
                type: 'context.compaction.ended',
                runId,
                payload: {
                    ...payload,
                    status,
                    willRetry: false,
                    error: { message: `${strategy}; trying the next preferred compaction method.` },
                },
            }),
        ];
    });
    const payload = { compactionId: 'full', trigger: 'automatic', strategy: 'context-full' } as const;
    const full = event({ type: 'context.compaction.started', runId, payload: { ...payload, reason: 'incomplete' } });
    const session = new AgentEventSession();
    const render = (state = session.getSnapshot()) => renderToStaticMarkup(<ChatWindow state={state} />);
    [start, ...tool].forEach(session.receive);
    for (const attempt of [...fallbacks, full]) {
        session.receive(attempt);
        const markup = render();
        expect(markup.match(/data-slot="chat-compaction"/g)).toHaveLength(1);
        expect(markup).toMatch(/>read<\/[\s\S]*?data-slot="chat-compaction"[\s\S]*?data-slot="chat-compaction-progress"/);
        expect(markup).not.toContain('上下文压缩失败');
        expect(markup).not.toContain('已跳过上下文压缩');
        expect(markup).not.toMatch(/snapcompact|handoff|shake|context-full/);
    }

    const completed = event({ type: 'context.compaction.ended', runId, payload: { ...payload, status } });
    session.receive(completed);
    for (const markup of [render(), render(createHistoryState([start, ...tool, ...fallbacks, full, completed]))]) {
        expect(markup.match(/data-slot="chat-compaction"/g)).toHaveLength(1);
        expect(markup).toMatch(/data-slot="chat-compaction"[\s\S]*?role="status"[\s\S]*?>上下文压缩失败<\//);
        expect(markup).not.toContain('data-slot="chat-compaction-progress"');
        expect(markup).not.toContain('context-full');
        expect(markup).not.toContain('已压缩上下文');
    }
});

test.each(['automatic', 'manual'] as const)('a terminal skipped %s compaction shows failure', (trigger) => {
    const event = eventFactory();
    const runId = 'skipped-compaction';
    const payload = { compactionId: 'skipped', trigger };
    const session = new AgentEventSession();
    const history = [event({ type: 'run.started', runId, payload: null })];
    const started = event({ type: 'context.compaction.started', runId, payload });
    const skipped = event({ type: 'context.compaction.ended', runId, payload: { ...payload, status: 'skipped' } });

    [...history, started].forEach(session.receive);
    expect(renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />)).toContain('data-slot="chat-compaction-progress"');
    session.receive(skipped);

    const standalone = event({ type: 'context.compaction.ended', payload: { ...payload, compactionId: 'standalone', status: 'skipped' } });
    const ended = event({ type: 'run.ended', runId, payload: { status: 'succeeded' } });
    for (const state of [
        session.getSnapshot(),
        createHistoryState([...history, started, skipped, ended]),
        createHistoryState([standalone]),
    ]) {
        const markup = renderToStaticMarkup(<ChatWindow state={state} />);
        expect(markup.match(/data-slot="chat-compaction"/g)).toHaveLength(1);
        expect(markup).toContain('上下文压缩失败');
        expect(markup).not.toContain('data-slot="chat-compaction-progress"');
    }
});

test.each(['succeeded', 'cancelled'] as const)('a skipped automatic fallback resolves to one badge when the run is %s', (status) => {
    const event = eventFactory();
    const runId = 'interrupted-fallback';
    const payload = { compactionId: 'shake', trigger: 'automatic', strategy: 'shake' } as const;
    const session = new AgentEventSession();
    const history = [
        event({ type: 'run.started', runId, payload: null }),
        event({ type: 'context.compaction.started', runId, payload: { ...payload, reason: 'overflow' } }),
        event({
            type: 'context.compaction.ended',
            runId,
            payload: {
                ...payload,
                status: 'skipped',
                willRetry: false,
                error: { message: 'Auto-shake found nothing eligible to drop; trying the next preferred compaction method.' },
            },
        }),
    ];
    history.forEach(session.receive);
    const render = () => renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />);
    expect(render().match(/data-slot="chat-compaction-progress"/g)).toHaveLength(1);

    if (status === 'succeeded') {
        const full = { ...payload, compactionId: 'full', strategy: 'context-full' } as const;
        const started = event({ type: 'context.compaction.started', runId, payload: { ...full, reason: 'overflow' } });
        session.receive(started);
        expect(render().match(/data-slot="chat-compaction"/g)).toHaveLength(1);
        expect(render().match(/data-slot="chat-compaction-progress"/g)).toHaveLength(1);
        const completed = event({ type: 'context.compaction.ended', runId, payload: { ...full, status: 'succeeded', willRetry: true } });
        session.receive(completed);
        history.push(started, completed);
    }
    const ended = event({ type: 'run.ended', runId, payload: { status } });
    session.receive(ended);
    for (const markup of [render(), renderToStaticMarkup(<ChatWindow state={createHistoryState([...history, ended])} />)]) {
        expect(markup.match(/data-slot="chat-compaction"/g)).toHaveLength(1);
        expect(markup).toContain(status === 'succeeded' ? '已压缩上下文' : '上下文压缩失败');
        expect(markup).not.toContain('已跳过上下文压缩');
        expect(markup).not.toContain('data-slot="chat-compaction-progress"');
    }
});

test('adjacent automatic skips share a compaction even without a fallback message', () => {
    const event = eventFactory();
    const runId = 'skipped-strategies';
    const start = event({ type: 'run.started', runId, payload: null });
    const attempts = ['shake', 'context-full'].flatMap((strategy) => {
        const payload = { compactionId: strategy, trigger: 'automatic', strategy } as const;
        return [
            event({ type: 'context.compaction.started', runId, payload }),
            event({ type: 'context.compaction.ended', runId, payload: { ...payload, status: 'skipped' } }),
        ];
    });
    const session = new AgentEventSession();
    session.receive(start);
    for (const attempt of attempts) {
        session.receive(attempt);
        const markup = renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />);
        expect(markup.match(/data-slot="chat-compaction"/g)).toHaveLength(1);
        if (attempt.type === 'context.compaction.started') expect(markup).not.toContain('上下文压缩失败');
    }
    const markup = renderToStaticMarkup(<ChatWindow state={createHistoryState([start, ...attempts])} />);
    expect(markup.match(/data-slot="chat-compaction"/g)).toHaveLength(1);
    expect(markup).toContain('上下文压缩失败');
});

test('compaction stays between the tool events that bracket its start, during a run and in history', () => {
    const event = eventFactory();
    const runId = 'mid-run-compaction';
    const payload = { compactionId: 'compact', trigger: 'automatic', strategy: 'context-full' } as const;
    const prefix = [
        event({ type: 'run.started', runId, payload: null }),
        event({ type: 'tool.call.ready', runId, payload: { toolCallId: 'before', messageId: 'work', toolName: 'read_before' } }),
        event({ type: 'tool.execution.ended', runId, payload: { toolCallId: 'before', status: 'succeeded' } }),
        event({ type: 'context.compaction.started', runId, payload }),
        event({ type: 'tool.call.ready', runId, payload: { toolCallId: 'after', messageId: 'work', toolName: 'read_after' } }),
    ];
    const terminal = [
        event({ type: 'context.compaction.ended', runId, payload: { ...payload, status: 'succeeded' } }),
        event({ type: 'tool.execution.ended', runId, payload: { toolCallId: 'after', status: 'succeeded' } }),
        event({ type: 'run.ended', runId, payload: { status: 'succeeded' } }),
    ];
    const session = new AgentEventSession();
    prefix.forEach(session.receive);
    const live = renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />);
    const history = renderToStaticMarkup(<ChatWindow state={createHistoryState([...prefix, ...terminal])} />);
    expect(live).toMatch(/read_before[\s\S]*?data-slot="chat-compaction-progress"[\s\S]*?read_after/);
    expect(history).toMatch(/read_before[\s\S]*?已压缩上下文[\s\S]*?read_after/);
    expect(history).not.toContain('data-slot="chat-tool-group"');
});

test('live compaction progress ends on completion or when its run stops', () => {
    const event = eventFactory();
    const session = new AgentEventSession();
    const runId = 'live-compaction';
    const first = { compactionId: 'first', trigger: 'automatic' } as const;
    const second = { compactionId: 'second', trigger: 'automatic' } as const;
    const render = () => renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />);
    session.receive(event({ type: 'run.started', runId, payload: null }));
    session.receive(event({ type: 'context.compaction.started', runId, payload: first }));
    const pending = render();
    expect(pending.match(/data-slot="chat-compaction"/g)).toHaveLength(1);
    expect(pending).toMatch(/data-badge-icon[^>]*><svg[^>]*lucide-loader-circle[^>]*motion-safe:animate-spin/);
    expect(pending).toMatch(/data-slot="chat-compaction"[\s\S]*?data-slot="chat-compaction-progress"[\s\S]*?role="status"/);
    expect(pending).toContain('[&amp;&gt;span&gt;span.invisible]:hidden');
    session.receive(event({ type: 'context.compaction.ended', runId, payload: { ...first, status: 'succeeded' } }));
    expect(render()).toContain('已压缩上下文');
    expect(render()).not.toContain('data-slot="chat-compaction-progress"');
    expect(render()).not.toContain('motion-safe:animate-spin');
    session.receive(event({ type: 'context.compaction.started', runId, payload: second }));
    session.receive(event({ type: 'run.ended', runId, payload: { status: 'cancelled' } }));
    expect(render()).toContain('上下文压缩未记录结果');
    expect(render()).toContain('已暂停');
    expect(render()).not.toContain('data-slot="chat-compaction-progress"');
});

test('concurrent compactions finish independently and keep their run when the end omits it', () => {
    const event = eventFactory();
    const session = new AgentEventSession();
    const runId = 'live-compaction';
    const first = { compactionId: 'first', trigger: 'automatic', strategy: 'context-full' } as const;
    const second = { compactionId: 'second', trigger: 'manual' } as const;
    const render = () => renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />);

    session.receive(event({ type: 'run.started', runId, payload: null }));
    session.receive(event({ type: 'context.compaction.started', runId, payload: first }));
    session.receive(event({ type: 'context.compaction.started', runId, payload: second }));
    expect(render().match(/data-slot="chat-compaction-progress"/g)).toHaveLength(2);

    session.receive(
        event({
            type: 'context.compaction.ended',
            payload: {
                compactionId: first.compactionId,
                trigger: first.trigger,
                status: 'failed',
            },
        }),
    );
    expect(render().match(/data-slot="chat-compaction-progress"/g)).toHaveLength(1);
    expect(render()).toContain('上下文压缩失败');
    expect(render()).not.toContain('context-full');
    expect(session.getSnapshot().compactions[first.compactionId]?.runId).toBe(runId);

    session.receive(event({ type: 'context.compaction.ended', payload: { ...second, status: 'cancelled' } }));
    expect(render()).toContain('上下文压缩已取消');
    expect(render()).not.toContain('data-slot="chat-compaction-progress"');
});

test('internal resume instructions are hidden during execution and in saved history', () => {
    const event = eventFactory();
    const runId = 'resume';
    const history = [
        event({ type: 'run.started', runId, payload: null }),
        event({
            type: 'message.ended',
            runId,
            payload: { messageId: 'directive', role: 'system', content: [textPart('<system-notice>Continue.</system-notice>')] },
        }),
        event({ type: 'message.ended', runId, payload: { messageId: 'answer', role: 'assistant', content: [textPart('继续处理任务')] } }),
    ];
    const session = new AgentEventSession();
    history.forEach(session.receive);
    const live = renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />);
    const saved = renderToStaticMarkup(
        <ChatWindow state={createHistoryState([...history, event({ type: 'run.ended', runId, payload: { status: 'succeeded' } })])} />,
    );

    for (const html of [live, saved]) {
        expect(html).toContain('继续处理任务');
        expect(html).not.toContain('system-notice');
        expect(html).not.toContain('data-navigation-label');
    }
    expect(saved).not.toContain('data-slot="chat-run-history"');
});

test('the composer switches its primary control between send, resume and stop', () => {
    const resumeAction = { label: 'Continue', onClick: () => {} };
    const resumed = renderToStaticMarkup(<PromptInput resumeAction={resumeAction} />);
    expect(resumed.match(/<button\b/g)).toHaveLength(1);
    expect(resumed).toMatch(/<button[^>]*type="button"[^>]*aria-label="Continue"/);
    expect(resumed).toContain('lucide-play');
    const unavailable = renderToStaticMarkup(<PromptInput resumeAction={{ label: 'Continue', title: 'Context unavailable' }} />);
    expect(unavailable).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Continue"/);
    expect(unavailable).toContain('title="Context unavailable"');
    const draft = renderToStaticMarkup(<PromptInput resumeAction={resumeAction} value="New question" />);
    expect(draft).toMatch(/<button[^>]*type="submit"[^>]*aria-label="beui.promptInput.send"/);
    expect(draft).toContain('lucide-arrow-up');
    const running = renderToStaticMarkup(<PromptInput resumeAction={resumeAction} loading onStop={() => {}} />);
    expect(running).toContain('aria-label="beui.promptInput.stop"');
    expect(running).toContain('lucide-square');
});

test('the composer shows a single model without opening a selector', () => {
    const markup = renderToStaticMarkup(<PromptInput models={[{ value: 'gpt-5.2', label: 'GPT-5.2' }]} model="gpt-5.2" />);

    expect(markup).toContain('GPT-5.2');
    expect(markup).not.toContain('aria-haspopup="listbox"');
});

test('inline attachments form one horizontally scrollable row of compact cards', () => {
    const markup = renderToStaticMarkup(
        <AttachmentUpload
            variant="inline"
            value={[
                { id: 'image', name: '截图.png', kind: 'image', previewUrl: 'blob:preview' },
                { id: 'file', name: 'system.md', kind: 'file' },
                { id: 'code', name: 'main.ts', kind: 'file' },
            ]}
        />,
    );

    expect(markup).toContain('overflow-x-auto');
    expect(markup.match(/w-52/g)?.length).toBeGreaterThanOrEqual(3);
    expect(markup.match(/h-\[72px\]/g)?.length).toBeGreaterThanOrEqual(3);
    // Common types get their own modern line icon from Catppuccin.
    expect(markup).toContain('i-catppuccin-markdown');
    expect(markup).toContain('i-catppuccin-typescript');
    expect(markup).not.toContain('lucide-paperclip');
});

test('common file types map to their own file icon', () => {
    const cases: [string, string][] = [
        ['report.pdf', 'i-catppuccin-pdf'],
        ['plan.docx', 'i-catppuccin-ms-word'],
        ['notes.pages', 'i-catppuccin-text'],
        ['data.xlsx', 'i-catppuccin-ms-excel'],
        ['budget.numbers', 'i-catppuccin-ms-excel'],
        ['deck.pptx', 'i-catppuccin-ms-powerpoint'],
        ['talk.key', 'i-catppuccin-ms-powerpoint'],
        ['README.md', 'i-catppuccin-markdown'],
        ['notes.txt', 'i-catppuccin-text'],
        ['config.yaml', 'i-catppuccin-yaml'],
        ['app.ts', 'i-catppuccin-typescript'],
        ['app.tsx', 'i-catppuccin-typescript-react'],
        ['main.py', 'i-catppuccin-python'],
        ['main.go', 'i-catppuccin-go'],
        ['Main.java', 'i-catppuccin-java'],
        ['index.html', 'i-catppuccin-html'],
        ['style.css', 'i-catppuccin-css'],
        ['data.json', 'i-catppuccin-json'],
        ['query.sql', 'i-catppuccin-database'],
        ['run.sh', 'i-catppuccin-bash'],
        ['archive.zip', 'i-catppuccin-zip'],
        ['Dockerfile', 'i-catppuccin-docker'],
        ['package.json', 'i-catppuccin-npm'],
        ['.gitignore', 'i-catppuccin-git'],
        ['custom.xyz', 'i-catppuccin-file'],
    ];
    for (const [name, icon] of cases) {
        const markup = renderToStaticMarkup(
            <AttachmentUpload variant="inline" value={[{ id: name, name, kind: 'file' }]} />,
        );
        if (!markup.includes(icon)) throw new Error(`${name} should use ${icon}`);
    }
});

function messageMarkup(html: string) {
    return html.match(/<article\b[\s\S]*?<\/article>/g)?.join('') ?? '';
}

function toolGroupTitle(chat: ChatSession) {
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    return html
        .split('data-slot="chat-tool-group"')[1]
        ?.split('</button>')[0]
        ?.match(/title="([^"]+)"/)?.[1];
}

const toolCall = (id: string, name: string): ChatContent => ({ type: 'toolCall', id, name, arguments: { path: `${id}.txt` } });

test('local text attachments render as filenames both live and after restoring history', () => {
    const filename = 'pasted-text-650e8400-e29b-41d4-a716-446655440000.txt';
    const path = `/Users/tester/Library/Application Support/wali/json/chat-attachments/${filename}`;
    const user = { role: 'user' as const, content: path };
    const session = new ChatSession();
    session.receive({ type: 'agent_start' });
    session.receive({ type: 'message_start', message: user });
    const render = (chat: ChatSession) => renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    const live = render(session);
    expect(live).toContain(`data-navigation-label="${filename}"`);
    expect(messageMarkup(live)).toContain(`title="${path}"`);

    const reopened = new ChatSession();
    reopened.loadHistory([{ startedAt: 1, endedAt: 2, status: 'complete', user, turns: [{ messages: [] }] }]);
    const restored = render(reopened);
    expect(restored).toContain(`data-navigation-label="${filename}"`);
    expect(messageMarkup(restored)).toContain(`title="${path}"`);
});

test('user bubbles and navigation show original skill references in live messages and history', () => {
    const event = eventFactory();
    const runId = 'skill-run';
    const skillPath = '/tmp/chat skills/fixture-skill/SKILL.md';
    const originalText = `## My request:\n[$fixture-skill](${skillPath})hi`;
    const started = event({ type: 'run.started', runId, payload: null });
    const received = event({
        type: 'message.ended', runId,
        payload: {
            role: 'user',
            messageId: 'user',
            originalText,
            content: [
                textPart(`# Skills\n\n## 1. fixture-skill\n\n- Path: ${skillPath}\n\nFixture instructions\n\n---\n\n${originalText}`),
                { kind: 'image', partIndex: 1, data: 'AA==', mimeType: 'image/png' },
            ],
        },
    });
    const pending = startChatRun(new AgentEventSession().getSnapshot(), runId, started.timestamp, { prompt: originalText });
    const session = new AgentEventSession();
    session.publish(pending);
    session.receive(received);

    for (const state of [pending, session.getSnapshot(), createHistoryState([started, received])]) {
        const markup = renderToStaticMarkup(<ChatWindow state={state} />);
        expect(markup).toContain('data-navigation-label="fixture-skillhi"');
        expect(markup).toMatch(/data-slot="chat-skill-reference"[^>]*>.*?fixture-skill<\/span><\/span>hi/);
        expect(markup).not.toContain(skillPath);
        expect(markup).not.toContain('Fixture instructions');
        expect(markup).not.toContain('# Skills');
        expect(markup).not.toContain('## My request:');
        if (state !== pending) expect(markup).toContain('src="data:image/png;base64,AA=="');
    }
});

test('attachment-only messages use the same read-only list in pending, live and restored states', () => {
    const event = eventFactory();
    const runId = 'attachment-run';
    const attachments = [
        { name: 'report.pdf', path: '/tmp/report.pdf' },
        { name: 'photo.PNG', path: '/tmp/photo.png' },
        { name: 'notes.mp3', path: '/tmp/notes.mp3' },
    ];
    const prompt = composeUserPrompt('', attachments, false);
    const started = event({ type: 'run.started', runId, payload: null });
    const finished = event({
        type: 'message.ended', runId,
        payload: {
            role: 'user', messageId: 'user', originalText: prompt,
            content: [textPart(prompt), { kind: 'image', partIndex: 1, data: 'AA==', mimeType: 'image/png' }],
        },
    });
    const pending = startChatRun(new AgentEventSession().getSnapshot(), runId, started.timestamp, { prompt });
    const session = new AgentEventSession();
    session.publish(pending);
    session.receive(finished);
    for (const state of [pending, session.getSnapshot(), createHistoryState([started, finished])]) {
        const markup = renderToStaticMarkup(<ChatWindow state={state} />);
        const message = messageMarkup(markup);
        expect(markup).toContain('data-navigation-label="report.pdf 等 3 个附件"');
        for (const { name } of attachments) expect(message).toContain(name);
        expect(message).toContain('i-catppuccin-pdf');
        expect(message).toContain('i-catppuccin-image');
        expect(message).toContain('i-catppuccin-audio');
        expect(message).not.toMatch(/<img|<input|<button|<a\b|# Files mentioned|## My request:|\/tmp\//);
    }
});

test('user message attachments render above the message text', () => {
    const event = eventFactory();
    const runId = 'attachment-order-run';
    const attachments = [{ name: 'report.pdf', path: '/tmp/report.pdf' }];
    const prompt = composeUserPrompt('请查看这个附件', attachments, false);
    const started = event({ type: 'run.started', runId, payload: null });
    const finished = event({
        type: 'message.ended',
        runId,
        payload: {
            role: 'user',
            messageId: 'user',
            originalText: prompt,
            content: [textPart(prompt)],
        },
    });
    const markup = renderToStaticMarkup(<ChatWindow state={createHistoryState([started, finished])} />);
    const message = messageMarkup(markup);
    expect(message.indexOf('report.pdf')).toBeGreaterThan(-1);
    expect(message.indexOf('请查看这个附件')).toBeGreaterThan(-1);
    expect(message.indexOf('report.pdf')).toBeLessThan(message.indexOf('请查看这个附件'));
});

test('read-only attachment thumbnails have no action controls or fallback to href', () => {
    const markup = renderToStaticMarkup(<AttachmentUpload variant="inline" readOnly value={[
        { id: 'image', name: 'photo.png', kind: 'image', previewUrl: 'blob:thumbnail' },
        { id: 'path', name: 'other.png', kind: 'image', href: '/tmp/other.png' },
    ]} />);
    expect(markup).toContain('src="blob:thumbnail"');
    expect(markup).toContain('i-catppuccin-image');
    expect(markup).not.toMatch(/<button|<input|\/tmp\/other\.png/);
});

test('completed intermediate text has no copy action while the agent continues using tools', () => {
    const chat = new ChatSession(() => 0);
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: {
            role: 'assistant',
            content: [{ type: 'text', text: "I'll explore the project structure first." }, toolCall('read', 'read')],
        },
    });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(html).toContain('I&#x27;ll explore the project structure first.');
    expect(html).not.toContain('beui.streamingResponse.copy');
});

test('only the last text block of each completed exchange offers a copy button without feedback', () => {
    const chat = new ChatSession(() => 0);
    for (const run of [1, 2]) {
        chat.receive({ type: 'agent_start' });
        chat.receive({ type: 'turn_start' });
        chat.receive({ type: 'message_end', message: { role: 'user', timestamp: run * 10, content: `问题${run}` } });
        chat.receive({ type: 'message_end', message: { role: 'assistant', timestamp: run * 10 + 1, content: '中间说明' } });
        chat.receive({ type: 'turn_start' });
        chat.receive({ type: 'message_end', message: { role: 'assistant', timestamp: run * 10 + 2, content: '末轮前一条消息' } });
        chat.receive({
            type: 'message_end',
            message: {
                role: 'assistant',
                timestamp: run * 10 + 3,
                content: [
                    { type: 'text', text: '末轮前一个正文块' },
                    { type: 'text', text: `最终正文${run}` },
                ],
            },
        });
        chat.receive({ type: 'done' });
    }
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    const exchanges = html.split('data-slot="chat-exchange"').slice(1);
    expect(exchanges).toHaveLength(2);
    for (const exchange of exchanges) {
        expect(exchange.match(/aria-label="beui\.streamingResponse\.\w+"/g)).toEqual(['aria-label="beui.streamingResponse.copy"']);
        expect(exchange.indexOf('beui.streamingResponse.copy')).toBeGreaterThan(exchange.indexOf('最终正文'));
        const history = exchange.slice(0, exchange.indexOf('data-slot="chat-final-answer"'));
        expect(history).not.toContain('beui.streamingResponse.copy');
    }
});

test('historical multi-turn exchanges retain their navigation and details while a new live exchange streams below', () => {
    const session = new ChatSession();
    session.loadHistory(
        [1, 2].map((id) => ({
            startedAt: id * 10000,
            endedAt: id * 10000 + 5000,
            status: 'complete' as const,
            user: { role: 'user' as const, content: `历史提问${id}` },
            turns: [
                {
                    messages: [
                        {
                            role: 'assistant' as const,
                            content: [
                                { type: 'thinking', thinking: `历史思考${id}` },
                                toolCall(`history-${id}`, 'read_file'),
                                { type: 'text', text: `中间回答${id}` },
                            ],
                        },
                        { role: 'toolResult' as const, toolCallId: `history-${id}`, content: `文件内容${id}` },
                    ],
                },
                { messages: [{ role: 'assistant' as const, content: `历史最终回答${id}` }] },
            ],
        })),
    );
    const render = () => renderToStaticMarkup(<ChatWindow state={session.getSnapshot()} />);
    const historical = render();
    expect(historical.match(/data-slot="chat-exchange"/g)).toHaveLength(2);
    expect(historical.match(/data-slot="chat-run-history"/g)).toHaveLength(2);
    expect(historical).toContain('data-navigation-label="历史提问1"');
    expect(historical).toContain('data-navigation-label="历史提问2"');
    expect(historical).not.toContain('data-slot="chat-run-loading"');
    expect(historical.match(/aria-label="beui.streamingResponse.copy"/g)).toHaveLength(2);
    for (const id of [1, 2]) {
        expect(historical).toContain(`历史思考${id}`);
        expect(historical).toContain(`文件内容${id}`);
        expect(historical).toContain(`中间回答${id}`);
        expect(historical).toContain(`历史最终回答${id}`);
    }
    session.receive({ type: 'agent_start' });
    session.receive({ type: 'turn_start' });
    session.receive({ type: 'message_end', message: { role: 'user', content: '新的提问' } });
    session.receive({ type: 'message_start', message: { role: 'assistant', content: [] } });
    session.receive({
        type: 'message_update',
        assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: '正在流式回答' },
    });
    const live = render();
    expect(live.match(/data-slot="chat-exchange"/g)).toHaveLength(3);
    expect(live.match(/data-slot="chat-run-history"/g)).toHaveLength(2);
    expect(live.match(/data-slot="chat-run-loading"/g)).toHaveLength(1);
    expect(live).toContain('data-navigation-label="新的提问"');
    const messages = messageMarkup(live);
    expect(messages.indexOf('历史最终回答2')).toBeLessThan(messages.indexOf('新的提问'));
    expect(messages.indexOf('新的提问')).toBeLessThan(messages.indexOf('正在流式回答'));
});

test('completed execution history initially collapses every thinking, tool group and individual tool detail', () => {
    const chat = new ChatSession(() => 0);
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: {
            role: 'assistant',
            content: [
                { type: 'thinking', thinking: '第一段思考' },
                toolCall('a', 'read'),
                toolCall('b', 'bash'),
                { type: 'thinking', thinking: '第二段思考' },
                toolCall('c', 'write_file'),
                { type: 'text', text: '完成回答' },
            ],
        },
    });
    for (const id of ['a', 'b', 'c'])
        chat.receive({ type: 'tool_execution_end', toolCallId: id, result: { content: [{ type: 'text', text: `${id}输出` }] } });
    chat.receive({ type: 'done' });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    const history = html.slice(html.indexOf('data-slot="chat-run-history"'), html.indexOf('data-slot="chat-final-answer"'));
    const toggles = [...history.matchAll(/<button\b[^>]*aria-expanded="([^"]+)"[^>]*>/g)];
    expect(toggles).toHaveLength(7); // Run + two thinking blocks + tool group + three tool details.
    expect(toggles.map((toggle) => toggle[1])).toEqual(Array(7).fill('false'));
    expect(history).toContain('a输出');
    expect(history).toContain('c输出');
    expect(history.match(/<button\b[^>]*>/)?.[0]).not.toContain('sticky');
});

test('tool command titles render as static text without blur or rolling transforms', () => {
    const chat = new ChatSession();
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: {
            role: 'assistant',
            content: [{ type: 'toolCall', id: 'command', name: 'bash', arguments: { command: 'grep -rn status /workspace' } }],
        },
    });
    for (const executing of [false, true]) {
        if (executing) chat.receive({ type: 'tool_execution_start', toolCallId: 'command', toolName: 'bash' });
        const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
        const title = html.match(/<span class="min-w-0 truncate font-medium text-foreground\/90">([\s\S]*?)<\/span>/)?.[1];
        expect(title).toBe('正在运行 grep -rn status /workspace');
        expect(html).not.toContain('data-slot="chat-tool-group"');
        expect(html.match(/<button\b[^>]*aria-expanded="[^"]+"[^>]*>/)?.[0]).toContain('aria-expanded="false"');
    }
});

test('completed tools and their group stay collapsed with an execution summary and ordered output', () => {
    const chat = new ChatSession();
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: {
            role: 'assistant',
            timestamp: 1,
            content: [toolCall('read-1', 'read_file'), toolCall('search-1', 'web_search'), toolCall('write-1', 'write_file')],
        },
    });
    for (const id of ['read-1', 'search-1', 'write-1']) {
        chat.receive({ type: 'tool_execution_end', toolCallId: id, result: { content: [{ type: 'text', text: `${id}输出` }] } });
    }
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_end', message: { role: 'assistant', content: '完成回答' } });
    chat.receive({ type: 'done' });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(html.match(/data-slot="chat-tool-group"/g)).toHaveLength(1);
    expect(toolGroupTitle(chat)).toBe('执行了工具');
    expect(
        html.slice(html.indexOf('data-slot="chat-tool-group"'), html.indexOf('</button>', html.indexOf('data-slot="chat-tool-group"'))),
    ).not.toContain('lucide-chevron');
    expect(html).not.toContain('次工具调用');
    const group = html.slice(html.indexOf('data-slot="chat-tool-group"'));
    expect([...group.matchAll(/<button\b[^>]*aria-expanded="([^"]+)"/g)].map((toggle) => toggle[1])).toEqual(Array(4).fill('false'));
    expect(group.indexOf('read-1输出')).toBeLessThan(group.indexOf('search-1输出'));
    expect(group.indexOf('search-1输出')).toBeLessThan(group.indexOf('write-1输出'));
});

for (const nextContent of ['thinking', 'text'] as const) {
    test(`fast tool groups retain the last command until the next ${nextContent} appears`, () => {
        const chat = new ChatSession();
        chat.receive({ type: 'turn_start' });
        chat.receive({
            type: 'message_end',
            message: {
                role: 'assistant',
                content: [
                    { type: 'toolCall', id: 'first', name: 'bash', arguments: { command: 'pwd' } },
                    { type: 'toolCall', id: 'last', name: 'bash', arguments: { command: 'git status --short' } },
                ],
            },
        });
        chat.receive({ type: 'tool_execution_end', toolCallId: 'first' });
        expect(toolGroupTitle(chat)).toBe('执行了 pwd');
        chat.receive({ type: 'tool_execution_start', toolCallId: 'last' });
        expect(toolGroupTitle(chat)).toBe('正在运行 git status --short');
        chat.receive({ type: 'tool_execution_end', toolCallId: 'last' });
        expect(toolGroupTitle(chat)).toBe('执行了 git status --short');

        chat.receive({ type: 'turn_end' });
        chat.receive({ type: 'turn_start' });
        chat.receive({ type: 'message_start', message: { role: 'assistant', content: [] } });
        chat.receive({ type: 'message_update', assistantMessageEvent: { type: `${nextContent}_start`, contentIndex: 0 } });
        expect(toolGroupTitle(chat)).toBe('执行了 git status --short');

        chat.receive({ type: 'message_update', assistantMessageEvent: { type: `${nextContent}_delta`, contentIndex: 0, delta: ' ' } });
        expect(toolGroupTitle(chat)).toBe('执行了 git status --short');

        chat.receive({ type: 'message_update', assistantMessageEvent: { type: `${nextContent}_delta`, contentIndex: 0, delta: '下一步' } });
        expect(toolGroupTitle(chat)).toBe('执行了工具');
    });
}

test('parallel tools retain the last command to finish even after ordered results and settlement', () => {
    const chat = new ChatSession();
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: { role: 'assistant', content: [toolCall('read', 'read_file'), toolCall('write', 'write_file')] },
    });
    for (const id of ['read', 'write']) chat.receive({ type: 'tool_execution_start', toolCallId: id });
    chat.receive({ type: 'tool_execution_end', toolCallId: 'write' });
    chat.receive({ type: 'tool_execution_end', toolCallId: 'read' });
    for (const id of ['read', 'write']) {
        chat.receive({ type: 'message_end', message: { role: 'toolResult', toolCallId: id, content: `${id}输出` } });
    }
    expect(toolGroupTitle(chat)).toBe('执行了 read_file');
    chat.receive({ type: 'done' });
    expect(toolGroupTitle(chat)).toBe('执行了 read_file');
});

test('a single completed tool stays collapsed without a group', () => {
    const chat = new ChatSession();
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_start', message: { role: 'assistant', timestamp: 1, content: [toolCall('single', 'bash')] } });
    chat.receive({ type: 'tool_execution_end', toolCallId: 'single', result: { content: [{ type: 'text', text: '单次输出' }] } });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(html).not.toContain('data-slot="chat-tool-group"');
    expect(html).toContain('单次输出');
    expect(html).toContain('aria-expanded="false"');
});

test('tool group summaries show the active command without a call count and keep every detail collapsed', () => {
    const chat = new ChatSession();
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: {
            role: 'assistant',
            content: [
                toolCall('read-1', 'read'),
                toolCall('command-1', 'bash'),
                toolCall('read-2', 'read_file'),
                toolCall('read-3', 'ls'),
                toolCall('read-4', 'read'),
                toolCall('command-2', 'exec_command'),
            ],
        },
    });
    chat.receive({
        type: 'tool_execution_start',
        toolCallId: 'command-1',
        toolName: 'bash',
        args: { path: 'command-1.txt', command: 'bun run build' },
    });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    const group = html.slice(html.indexOf('data-slot="chat-tool-group"'));
    const header = group.slice(0, group.indexOf('</button>'));
    expect(header).toContain('正在运行 bun run build');
    expect(header).not.toContain('次工具调用');
    expect([...group.matchAll(/<button\b[^>]*aria-expanded="([^"]+)"/g)].map((toggle) => toggle[1])).toEqual(Array(7).fill('false'));
    for (const id of ['read-1', 'command-1', 'read-2', 'read-3', 'read-4', 'command-2']) {
        expect(group).toContain(`${id}.txt`);
    }
});

test('consecutive tools group across messages, but thinking and text split tool groups', () => {
    const chat = new ChatSession();
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_end', message: { role: 'assistant', timestamp: 1, content: [toolCall('a', 'bash')] } });
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: {
            role: 'assistant',
            timestamp: 2,
            content: [
                toolCall('b', 'edit_file'),
                { type: 'thinking', thinking: '工具间思考' },
                toolCall('c', 'read'),
                { type: 'text', text: '工具间回答' },
                toolCall('d', 'bash'),
                toolCall('e', 'bash'),
            ],
        },
    });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(html.match(/data-slot="chat-tool-group"/g)).toHaveLength(2);
    const messages = messageMarkup(html);
    expect(messages.indexOf('a.txt')).toBeLessThan(messages.indexOf('b.txt'));
    expect(messages.indexOf('b.txt')).toBeLessThan(messages.indexOf('工具间思考'));
    expect(messages.indexOf('工具间思考')).toBeLessThan(messages.indexOf('c.txt'));
    expect(messages.indexOf('c.txt')).toBeLessThan(messages.indexOf('工具间回答'));
    expect(messages.indexOf('工具间回答')).toBeLessThan(messages.indexOf('d.txt'));
});

test('a streaming tool group keeps live output and failure status available in its summary', () => {
    const chat = new ChatSession();
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: { role: 'assistant', timestamp: 1, content: [toolCall('a', 'bash'), toolCall('b', 'unknown_tool')] },
    });
    chat.receive({ type: 'tool_execution_end', toolCallId: 'a', isError: true, result: { content: [{ type: 'text', text: '失败输出' }] } });
    chat.receive({ type: 'tool_execution_update', toolCallId: 'b', partialResult: { content: [{ type: 'text', text: '实时输出' }] } });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(html).toContain('data-slot="chat-tool-group"');
    const liveGroup = html.slice(html.indexOf('data-slot="chat-tool-group"'));
    expect(liveGroup.match(/<button\b[^>]*>/)?.[0]).toContain('aria-expanded="false"');
    expect(html).toContain('正在运行 unknown_tool');
    expect(html).toContain('1 个失败');
    expect(html).toContain('unknown_tool');
    expect(html).toContain('失败输出');
    expect(html).toContain('实时输出');
    chat.receive({ type: 'tool_execution_end', toolCallId: 'b', result: { content: [{ type: 'text', text: '最终工具输出' }] } });
    expect(chat.getSnapshot().status).toBe('running');
    const toolsDone = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(toolsDone.slice(toolsDone.indexOf('data-slot="chat-tool-group"')).match(/<button\b[^>]*>/)?.[0]).toContain(
        'aria-expanded="false"',
    );
    expect(toolsDone).toContain('最终工具输出');
    chat.receive({ type: 'agent_settled' });
    const settled = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(settled).toContain('data-slot="chat-run-history"');
    expect(settled).toContain('data-slot="chat-tool-group"');
    expect(settled.slice(settled.indexOf('data-slot="chat-tool-group"')).match(/<button\b[^>]*>/)?.[0]).toContain('aria-expanded="false"');
});

test('shows text-only agent progress before the first delta without inventing execution time', () => {
    let now = 1_000;
    const chat = new ChatSession(() => now);
    const render = () => renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    chat.receive({ type: 'agent_start' });
    const pending = render();
    expect(pending).toContain('data-slot="chat-run-loading"');
    expect(pending).toContain('aria-label="准备中"');
    expect(pending).not.toContain('translateY(-6.4px)');
    expect(pending).not.toContain('grid-cols-3');
    expect(pending).toContain('data-slot="chat-activity-text"');
    expect(pending).toContain('grid overflow-hidden text-left'); // Shared surface for every randomly selected effect.
    expect(pending.indexOf('data-slot="chat-run-loading"')).toBeGreaterThan(pending.indexOf('data-slot="message-scroller"'));
    expect(pending).toContain('sticky top-0');
    expect(pending).not.toContain('用时 ');

    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_end', message: { role: 'user', timestamp: 1, content: '问题一' } });
    chat.receive({ type: 'message_end', message: { role: 'assistant', timestamp: 2, content: '回答一' } });
    chat.receive({ type: 'turn_end' });
    expect(render()).toContain('data-slot="chat-run-loading"');
    const live = render();
    expect(live.match(/data-slot="chat-run-loading"/g)).toHaveLength(1);
    const userStart = live.indexOf('data-from="user"');
    const loadingStart = live.indexOf('data-slot="chat-run-loading"');
    const assistantStart = live.indexOf('data-from="assistant"');
    expect(userStart).toBeGreaterThan(-1);
    expect(loadingStart).toBeGreaterThan(userStart);
    expect(loadingStart).toBeLessThan(assistantStart);
    now = 8_000;
    chat.receive({ type: 'agent_settled' });
    expect(render()).not.toContain('data-slot="chat-run-loading"');
    expect(render()).not.toContain('用时 ');

    now = 20_000;
    chat.receive({ type: 'agent_start' });
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_end', message: { role: 'user', timestamp: 3, content: '问题二' } });
    chat.receive({ type: 'message_end', message: { role: 'assistant', timestamp: 4, content: '回答二' } });
    now = 143_000;
    chat.receive({ type: 'done' });
    const complete = render();
    expect(complete).not.toContain('用时 ');
    expect(complete).not.toContain('data-slot="chat-run-loading"');
});

test('formats completed duration at minute and hour boundaries', () => {
    for (const [seconds, duration] of [
        [59, '59秒'],
        [60, '1分 0秒'],
        [3599, '59分 59秒'],
        [3600, '1小时 0分 0秒'],
        [3723, '1小时 2分 3秒'],
        [90061, '25小时 1分 1秒'],
    ] as const) {
        let now = 0;
        const chat = new ChatSession(() => now);
        chat.receive({ type: 'agent_start' });
        chat.receive({ type: 'turn_start' });
        chat.receive({ type: 'message_end', message: { role: 'assistant', content: [{ type: 'thinking', thinking: '思考' }] } });
        chat.receive({ type: 'message_end', message: { role: 'assistant', content: '长任务' } });
        now = seconds * 1000;
        chat.receive({ type: 'done' });
        expect(renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />)).toContain(`用时 ${duration}`);
    }
});

test('running status keeps the animated activity without an elapsed counter', () => {
    const chat = new ChatSession(() => 0);
    chat.receive({ type: 'agent_start' });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    const loading = html.slice(html.indexOf('data-slot="chat-run-loading"'));
    expect(loading).toContain('data-slot="chat-activity-text"');
    expect(loading).toContain('aria-label="准备中"');
    expect(loading).not.toContain('tabular-nums text-muted-foreground/70');
    expect(loading).not.toMatch(/\d+(?:\.\d+)?[smh]\s*<\/span>/);
});

test('agent loading label follows events through thinking, tools, answer preparation and text without a fixed cycle', () => {
    const chat = new ChatSession(() => Date.now());
    const expectLabel = (label: string) => {
        const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
        const loading = html.slice(html.indexOf('data-slot="chat-run-loading"'));
        expect(loading.match(/aria-label="([^"]+)"/)?.[1]).toBe(label);
    };
    chat.receive({ type: 'agent_start' });
    expectLabel('准备中');
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'thinking_start', contentIndex: 0 } });
    expectLabel('思考中');
    chat.receive({
        type: 'message_update',
        assistantMessageEvent: { type: 'toolcall_start', contentIndex: 1, id: 'search', toolName: 'web_search' },
    });
    expectLabel('准备调用工具');
    chat.receive({ type: 'tool_execution_start', toolCallId: 'search', toolName: 'web_search' });
    expectLabel('搜索中');
    chat.receive({ type: 'tool_execution_update', toolCallId: 'search', partialResult: { content: [{ type: 'text', text: '搜索结果' }] } });
    expectLabel('搜索中');
    chat.receive({ type: 'tool_execution_end', toolCallId: 'search', result: { content: [] } });
    expectLabel('准备回答');
    chat.receive({ type: 'turn_end', stopReason: 'toolUse' });
    chat.receive({ type: 'turn_start' });
    expectLabel('准备回答');
    chat.receive({
        type: 'message_update',
        assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: '先解释' },
    });
    expectLabel('正在回答');
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'thinking_start', contentIndex: 1 } });
    expectLabel('思考中');
    chat.receive({ type: 'tool_execution_start', toolCallId: 'read', toolName: 'read_file' });
    expectLabel('读取文件中');
    chat.receive({ type: 'tool_execution_start', toolCallId: 'edit', toolName: 'apply_patch' });
    expectLabel('编辑文件中');
    chat.receive({ type: 'tool_execution_end', toolCallId: 'edit', result: { content: [] } });
    expectLabel('读取文件中');
    chat.receive({ type: 'tool_execution_end', toolCallId: 'read', result: { content: [] } });
    expectLabel('准备回答');
    chat.receive({ type: 'tool_execution_start', toolCallId: 'shell', toolName: 'bash' });
    expectLabel('运行命令中');
    chat.receive({ type: 'tool_execution_end', toolCallId: 'shell', result: { content: [] } });
    chat.receive({
        type: 'message_update',
        assistantMessageEvent: { type: 'text_delta', contentIndex: 2, delta: '最后回答' },
    });
    expectLabel('正在回答');
    chat.receive({ type: 'message_end', message: { role: 'assistant' } });
    expectLabel('正在收尾');
    chat.receive({ type: 'done' });
    expect(renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />)).not.toContain('data-slot="chat-run-loading"');
});

test('intermediate thinking completion never displays a fake zero-second run duration', () => {
    const chat = new ChatSession();
    chat.receive({ type: 'agent_start' });
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_end', message: { role: 'assistant', content: [{ type: 'thinking', thinking: '中间思考' }] } });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(html).toContain('data-slot="chat-run-loading"');
    expect(html).not.toContain('beui.agentActivity.summary.thoughtFor');
});

test('thinking stays visible while streaming and collapses when its message ends', () => {
    const chat = new ChatSession();
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_update',
        assistantMessageEvent: { type: 'thinking_delta', contentIndex: 0, delta: '正在思考' },
    });
    const streaming = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    const thinkingStart = streaming.indexOf('data-state="working" data-content="text"');
    expect(thinkingStart).toBeGreaterThan(-1);
    const liveThinking = streaming.slice(thinkingStart);
    expect(liveThinking.match(/role="region"[^>]+/)?.[0]).toContain('aria-hidden="false"');
    expect(liveThinking).toContain('正在思考');
    chat.receive({
        type: 'message_update',
        assistantMessageEvent: { type: 'thinking_delta', contentIndex: 0, delta: '，刚完成的思考内容' },
    });
    chat.receive({
        type: 'message_end',
        message: { role: 'assistant', content: [{ type: 'thinking', thinking: '正在思考，刚完成的思考内容' }] },
    });
    chat.receive({ type: 'tool_execution_start', toolCallId: 'next-tool', toolName: 'read_file' });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    const thinking = html.match(/<div data-state="(?:open|closed)" data-content="text"[\s\S]*?<\/button>/)?.[0];
    expect(thinking).toBeDefined();
    expect(thinking).toContain('aria-expanded="false"');
    expect(html).toContain('刚完成的思考内容');
    expect(html).toContain('读取文件中');
});

test('settled runs collapse all earlier turns and final reasoning, leaving only the final turn text outside', () => {
    let now = 1_000;
    const chat = new ChatSession(() => now);
    chat.receive({ type: 'agent_start' });
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_end', message: { role: 'user', timestamp: 1, content: '测试问题' } });
    chat.receive({
        type: 'message_end',
        message: {
            role: 'assistant',
            timestamp: 2,
            content: [
                { type: 'thinking', thinking: '前轮思考' },
                { type: 'toolCall', id: 'history-tool', name: 'bash', arguments: { command: 'pwd' } },
                { type: 'text', text: '前轮回答' },
            ],
        },
    });
    chat.receive({ type: 'tool_execution_end', toolCallId: 'history-tool', result: { content: [{ type: 'text', text: '工具结果' }] } });
    chat.receive({ type: 'turn_end', stopReason: 'toolUse' });
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: {
            role: 'assistant',
            timestamp: 3,
            content: [
                { type: 'thinking', thinking: '末轮思考' },
                { type: 'text', text: '最终回答' },
            ],
        },
    });
    const render = () => renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(render()).not.toContain('data-slot="chat-run-history"');
    now = 124_000;
    chat.receive({ type: 'agent_settled', aborted: false });
    const html = render();
    expect(html).toContain('用时 2分 3秒');
    expect(html).toContain('aria-expanded="false"');
    const historyStart = html.indexOf('data-slot="chat-run-history"');
    const answerStart = html.indexOf('data-slot="chat-final-answer"');
    const history = html.slice(historyStart, answerStart);
    expect(historyStart).toBeGreaterThan(-1);
    expect(answerStart).toBeGreaterThan(historyStart);
    expect(history).toContain('aria-hidden="true"');
    expect(history).toContain('前轮思考');
    expect(history).toContain('工具结果');
    expect(history).toContain('前轮回答');
    expect(history).toContain('末轮思考');
    expect(history).not.toContain('最终回答');
    expect(html.slice(answerStart)).toContain('最终回答');
    expect(html.slice(answerStart)).not.toContain('末轮思考');

    now = 200_000;
    chat.receive({ type: 'agent_start' });
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_end', message: { role: 'user', timestamp: 4, content: '第二个问题' } });
    expect(render()).toContain('用时 2分 3秒');
    expect(render().match(/data-slot="chat-run-history"/g)).toHaveLength(1);
});

test('a single-turn run keeps its answer visible and puts its thinking in the history', () => {
    const chat = new ChatSession(() => 0);
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: {
            role: 'assistant',
            timestamp: 1,
            content: [
                { type: 'thinking', thinking: '单轮思考' },
                { type: 'text', text: '单轮答案' },
            ],
        },
    });
    chat.receive({ type: 'done' });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    const answerStart = html.indexOf('data-slot="chat-final-answer"');
    expect(html.slice(0, answerStart)).toContain('单轮思考');
    expect(html.slice(answerStart)).toContain('单轮答案');
    expect(html.slice(answerStart)).not.toContain('单轮思考');
    expect(html).toContain('用时 0秒');
});

test('thinking inside a completed execution record keeps its own disclosure control', () => {
    const chat = new ChatSession(() => 0);
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: {
            role: 'assistant',
            content: [
                { type: 'thinking', thinking: '可独立收起的思考正文' },
                { type: 'text', text: '最终正文' },
            ],
        },
    });
    chat.receive({ type: 'done' });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    const thinking = html.match(/<div data-state="(?:open|closed)" data-content="text"[\s\S]*?<\/button>/)?.[0];
    expect(thinking).toBeDefined();
    expect(thinking).toContain('aria-expanded=');
    expect(thinking).toContain('aria-controls=');
    expect(thinking).toContain('思考');
    expect(html).toContain('可独立收起的思考正文');
});

test.each([false, true])('a final turn without text never promotes an earlier answer to final (cancelled: %s)', (aborted) => {
    const chat = new ChatSession(() => 0);
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_end', message: { role: 'assistant', timestamp: 1, content: '中间说明' } });
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: { role: 'assistant', timestamp: 2, content: [{ type: 'thinking', thinking: '最后思考' }] },
    });
    chat.receive({ type: 'done', aborted });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(html).toContain('data-slot="chat-run-history"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('用时 0秒');
    expect(html).not.toContain('data-slot="chat-final-answer"');
    expect(html).toContain('中间说明');
    expect(html).toContain('最后思考');
    expect(html).not.toContain('beui.streamingResponse.copy');

    chat.receive({ type: 'turn_start' });
    const continuing = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(continuing.indexOf('data-slot="chat-run-loading"')).toBeGreaterThan(continuing.indexOf('中间说明'));
    chat.receive({ type: 'message_end', message: { role: 'assistant', content: '下次运行的结果' } });
    chat.receive({ type: 'done' });
    const next = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(next.match(/用时 0秒/g)).toHaveLength(1);
});

test('cancellation folds earlier turns and keeps the final partial answer visible', () => {
    for (const aborted of [true, false]) {
        const chat = new ChatSession(() => 0);
        chat.receive({ type: 'turn_start' });
        chat.receive({ type: 'message_end', message: { role: 'assistant', content: '前轮回答' } });
        chat.receive({ type: 'turn_end' });
        chat.receive({ type: 'turn_start' });
        chat.receive({
            type: 'message_end',
            message: { role: 'assistant', content: '未完成的回答', ...(aborted ? {} : { stopReason: 'error', errorMessage: '执行失败' }) },
        });
        chat.receive({ type: 'agent_settled', aborted });
        const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
        if (aborted) {
            const historyStart = html.indexOf('data-slot="chat-run-history"');
            const answerStart = html.indexOf('data-slot="chat-final-answer"');
            expect(historyStart).toBeGreaterThan(-1);
            expect(answerStart).toBeGreaterThan(historyStart);
            const history = html.slice(historyStart, answerStart);
            expect(history).toContain('aria-hidden="true"');
            expect(history).toContain('前轮回答');
            expect(history).not.toContain('未完成的回答');
            expect(html.slice(answerStart)).toContain('未完成的回答');
        } else {
            expect(html).not.toContain('data-slot="chat-run-history"');
        }
        expect(html).toContain('未完成的回答');
        expect(html).not.toContain('beui.streamingResponse.copy');
        expect(chat.getSnapshot().runs[0]).toMatchObject({ endedAt: 0, status: aborted ? 'cancelled' : 'error' });
    }
});

test('navigation groups each user question with all agent turns and previews the final answer', () => {
    const chat = new ChatSession();
    for (let run = 0; run < 2; run++) {
        chat.receive({ type: 'agent_start' });
        chat.receive({ type: 'turn_start' });
        chat.receive({
            type: 'message_end',
            message: { role: 'user', timestamp: run * 10, content: [{ type: 'text', text: `问题${run}` }] },
        });
        chat.receive({
            type: 'message_end',
            message: {
                role: 'assistant',
                timestamp: run * 10 + 1,
                content: [
                    { type: 'thinking', thinking: '中间思考' },
                    { type: 'toolCall', id: `tool-${run}`, name: 'bash', arguments: { command: 'pwd' } },
                ],
            },
        });
        chat.receive({ type: 'turn_end', stopReason: 'toolUse' });
        chat.receive({ type: 'turn_start' });
        const streaming = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
        expect(streaming.match(/data-slot="chat-exchange"/g)).toHaveLength(run + 1);
        expect(chat.getSnapshot().status).toBe('running');
        chat.receive({
            type: 'message_end',
            message: { role: 'assistant', timestamp: run * 10 + 2, content: [{ type: 'text', text: `最终回答${run}` }] },
        });
        chat.receive({ type: 'agent_settled', aborted: false });
    }
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(html.match(/data-slot="chat-exchange"/g)).toHaveLength(2);
    expect(html.match(/data-slot="message"/g)).toHaveLength(6);
    expect(html).toContain('data-navigation-label="问题0"');
    expect(html).toContain('data-navigation-description="最终回答0"');
});

test('renders each serial phase before the source has finished and retains previous turns', () => {
    const chat = new ChatSession();
    const render = () => renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    chat.receive({ type: 'agent_start' });
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_start', message: { role: 'assistant', timestamp: 1, content: [] } });
    chat.receive({
        type: 'message_update',
        assistantMessageEvent: { type: 'thinking_delta', contentIndex: 0, delta: '正在检查唯一问题' },
    });
    expect(render()).toContain('正在检查唯一问题');
    expect(chat.getSnapshot().status).toBe('running');
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'thinking_end', contentIndex: 0 } });
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'toolcall_start', contentIndex: 1, id: 'a', toolName: 'bash' } });
    chat.receive({ type: 'tool_execution_update', toolCallId: 'a', partialResult: { content: [{ type: 'text', text: '即时工具输出' }] } });
    expect(render()).toContain('即时工具输出');
    chat.receive({
        type: 'tool_execution_end',
        toolCallId: 'a',
        result: { content: [{ type: 'text', text: '即时工具输出' }] },
        isError: false,
    });
    chat.receive({ type: 'turn_end', stopReason: 'toolUse' });
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_start', message: { role: 'assistant', timestamp: 2, content: [] } });
    chat.receive({
        type: 'message_update',
        assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: '回答还未完成' },
    });
    const html = render();
    expect(html).toContain('回答还未完成');
    const messages = messageMarkup(html);
    expect(messages.indexOf('即时工具输出')).toBeLessThan(messages.indexOf('回答还未完成'));
    expect(chat.getSnapshot().status).toBe('running');
});

function renderAnswer(text: string, complete = false): string {
    const chat = new ChatSession();
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_start', message: { role: 'assistant', timestamp: 1, content: [] } });
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: text } });
    if (complete) chat.receive({ type: 'message_end', message: { role: 'assistant', timestamp: 1, content: [{ type: 'text', text }] } });
    return renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
}

test('renders Markdown headings, inline code, lists, links and tables in assistant text', () => {
    const html = renderAnswer(
        '# 示例\n\n**重点**与 `value`\n\n- 一\n- 二\n\n[文档](https://example.com)\n\n| 列 | 值 |\n| --- | --- |\n| A | B |',
    );
    expect(html).toContain('<h1');
    expect(html).toMatch(/<strong>(?:<span>)?重点(?:<\/span>)?<\/strong>/);
    expect(html).toContain('<code>value</code>');
    expect(html).toContain('<ul>');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('<table>');
});

test('Markdown links have explicit blue styling and distinguishable focus states', () => {
    const html = messageMarkup(renderAnswer('[文档](https://example.com) 和 [源码](./src/main.tsx)', true));
    const links = [...html.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]);
    expect(links).toHaveLength(2);
    for (const link of links) {
        expect(link).toContain('text-blue-600');
        expect(link).toContain('focus-visible:ring-2');
    }
});

test('renders display equations including the supplied sequence formula as accessible math', () => {
    for (const text of ['$$a_n = a_1 q^{,n-1}$$', '$$\na_n = a_1 q^{n-1}\n$$']) {
        const html = messageMarkup(renderAnswer(text, true));
        expect(html).toContain('class="katex-display"');
        expect(html).toContain('<math');
        expect(html).toContain('<msub>');
        expect(html).toContain('<msup>');
        expect(html).not.toContain('$$');
    }
});

test('renders inline dollar math and LaTeX bracket delimiters within Markdown', () => {
    const html = messageMarkup(renderAnswer('**通项**为 $a_n = a_1 q^{n-1}$，且 \\(q > 0\\)。\n\n\\[\\frac{1}{2}\\]', true));
    expect(html).toContain('<strong>通项</strong>');
    expect(html.match(/class="katex"/g)).toHaveLength(3);
    expect(html.match(/class="katex-display"/g)).toHaveLength(1);
    expect(html).toContain('<mfrac>');
});

test('keeps code, escaped dollars and currency literal while rendering adjacent equations', () => {
    const html = messageMarkup(renderAnswer('`$a_n$` 和 \\$x\\$，价格 $5 和 $10。\n\n```text\n$$a_n$$\n```\n\n$x^2$', true));
    expect(html).toContain('<code>$a_n$</code>');
    expect(html).toContain('$x$，价格 $5 和 $10。');
    expect(html).toContain('$$a_n$$');
    expect(html.match(/class="katex"/g)).toHaveLength(1);
});

test('incomplete streamed math stays readable and renders once its delimiter arrives', () => {
    const partial = messageMarkup(renderAnswer('结果：$a_n = a_1 q^{'));
    expect(partial).toContain('$a_n = a_1 q^{');
    expect(partial).not.toContain('class="katex"');
    const complete = messageMarkup(renderAnswer('结果：$a_n = a_1 q^{n-1}$'));
    expect(complete).toContain('class="katex"');
});

test('invalid math does not break the answer and math commands cannot inject links or HTML', () => {
    const html = messageMarkup(
        renderAnswer('$\\frac{1}{$ 后续正文\n\n$\\href{javascript:alert(1)}{点击}$\n\n<img src=x onerror=alert(1)>', true),
    );
    expect(html).toContain('后续正文');
    expect(html).toContain('katex-error');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
});

test('renders an unfinished code fence immediately using the existing streaming code block', () => {
    const html = renderAnswer('示例：\n\n```java\nclass Demo {\n');
    expect(html).toContain('class Demo {');
    expect(html).toContain('beui.codeBlock.writing');
    expect(html).toContain('beui.codeBlock.copy');
    expect(html).toContain('>java</span>');
    expect(messageMarkup(html)).not.toContain('```java');
});

test('a closed code fence becomes ready while the rest of the answer continues streaming', () => {
    const html = renderAnswer('```json\n{"ok":true}\n```\n\n继续回答');
    expect(html).toContain('beui.codeBlock.ready');
    expect(html).not.toContain('beui.codeBlock.writing');
    expect(html).toContain('继续回答');
});

test('completed Mermaid fences use a diagram surface and retain their source', () => {
    for (const code of ['flowchart LR\n    A[开始] --> B[结束]', 'sequenceDiagram\n    Alice->>Bob: Hello']) {
        const html = renderAnswer(`\`\`\`mermaid\n${code}\n\`\`\`\n\n继续回答`);
        expect(html).toContain('data-slot="mermaid-diagram"');
        expect(html).toContain('data-state="loading"');
        expect(html).toContain('<details');
        expect(html).not.toContain('beui.codeBlock.writing');
        expect(html).toContain('继续回答');
    }
});

test('unfinished Mermaid fences show streaming source until the closing fence arrives', () => {
    const html = renderAnswer('```mermaid\nflowchart LR\nA -->');
    expect(html).toContain('beui.codeBlock.writing');
    expect(html).not.toContain('data-slot="mermaid-diagram"');
});

test('a final Mermaid fence without closing backticks can still render', () => {
    const html = renderAnswer('```mermaid\nflowchart LR\nA --> B', true);
    expect(html).toContain('data-slot="mermaid-diagram"');
});

test('unknown languages preserve code and unsafe HTML and links are not executed', () => {
    const html = renderAnswer(
        '```unknown-lang\n<script>alert(1)</script>\n```\n\n<script>alert(2)</script>\n\n[x](javascript:alert(3))',
        true,
    );
    expect(html).toContain('unknown-lang');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('href="javascript:');
});
