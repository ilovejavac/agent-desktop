// @ts-ignore
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ChatSession } from '../src/features/chat/model/session.ts';
import type { ChatContent } from '../src/features/chat/model/types.ts';

// Renderer modules inspect preload availability at import time; no preload in this test.
Object.defineProperty(globalThis, 'window', { value: new EventTarget(), configurable: true });
await i18next.use(initReactI18next).init({ lng: 'zh', resources: {} });
const { ChatWindow } = await import('../src/features/chat/ui/chat-window.tsx');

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

test('shows text-only agent progress before the first delta and elapsed time on completion', () => {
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
    expect(render()).toContain('用时 7秒');

    now = 20_000;
    chat.receive({ type: 'agent_start' });
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_end', message: { role: 'user', timestamp: 3, content: '问题二' } });
    chat.receive({ type: 'message_end', message: { role: 'assistant', timestamp: 4, content: '回答二' } });
    now = 143_000;
    chat.receive({ type: 'done' });
    const complete = render();
    expect(complete).toContain('用时 7秒');
    expect(complete).toContain('用时 2分 3秒');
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
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'thinking_end', contentIndex: 0 } });
    expectLabel('准备回答');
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
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'text_start', contentIndex: 0 } });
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
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'text_end', contentIndex: 2 } });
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

test('thinking stays visible while streaming and collapses as soon as thinking ends', () => {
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
    chat.receive({ type: 'message_update', assistantMessageEvent: { type: 'thinking_end', contentIndex: 0 } });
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

test('a final turn without text never promotes an earlier answer to final', () => {
    const chat = new ChatSession(() => 0);
    chat.receive({ type: 'turn_start' });
    chat.receive({ type: 'message_end', message: { role: 'assistant', timestamp: 1, content: '中间说明' } });
    chat.receive({ type: 'turn_start' });
    chat.receive({
        type: 'message_end',
        message: { role: 'assistant', timestamp: 2, content: [{ type: 'thinking', thinking: '最后思考' }] },
    });
    chat.receive({ type: 'done' });
    const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
    expect(html).toContain('data-slot="chat-run-history"');
    expect(html).not.toContain('data-slot="chat-final-answer"');
    expect(html).toContain('中间说明');
    expect(html).toContain('最后思考');
    expect(html).not.toContain('beui.streamingResponse.copy');
});

test('failed and cancelled runs keep partial content visible', () => {
    for (const aborted of [true, false]) {
        const chat = new ChatSession(() => 0);
        chat.receive({ type: 'turn_start' });
        chat.receive({
            type: 'message_end',
            message: { role: 'assistant', content: '未完成的回答', ...(aborted ? {} : { stopReason: 'error', errorMessage: '执行失败' }) },
        });
        chat.receive({ type: 'agent_settled', aborted });
        const html = renderToStaticMarkup(<ChatWindow state={chat.getSnapshot()} />);
        expect(html).not.toContain('data-slot="chat-run-history"');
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
