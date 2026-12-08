import type { AgentEvent, AgentEventData, JsonValue, MessagePart, Outcome } from '@centlu/agent-core';
import { createChatOptions } from '../service/chat/chat-options.ts';
import type { ModelProfile } from '../service/model/model.model.ts';
import { ChatSession as EventSession } from '../src/features/chat/model/session.ts';

export const chatFixtureProfile: ModelProfile = {
    modelId: 'test-model',
    name: 'Test model',
    protocol: 'openai-responses',
    baseurl: 'http://127.0.0.1:3425',
    model: 'fixture-model',
    contextWindow: 450000,
    maxTokens: 128000,
    thinkingLevel: 'high',
    cwd: typeof process === 'undefined' ? '/' : process.cwd(),
    apiKey: 'fixture-key',
};

export const chatOptions = createChatOptions(chatFixtureProfile);

export function eventFactory(sessionId = 'session-1') {
    let seq = 0;
    return (data: AgentEventData, turnId?: string, timestamp = seq + 1): AgentEvent => ({
        ...data,
        id: `${sessionId}:${++seq}`,
        sessionId,
        seq,
        timestamp,
        turnId,
    });
}

export function textPart(text: string, partIndex = 0): MessagePart {
    return { kind: 'text', partIndex, text };
}

export type FixtureContent = {
    type: string;
    text?: string;
    thinking?: string;
    id?: string;
    name?: string;
    arguments?: JsonValue;
};

type FixtureMessage = {
    role: 'user' | 'assistant' | 'toolResult';
    content?: string | FixtureContent[];
    timestamp?: number;
    stopReason?: string;
    errorMessage?: string;
    toolCallId?: string;
    toolName?: string;
    isError?: boolean;
    durationMs?: number;
};

export type FixtureHistory = {
    startedAt: number;
    endedAt: number;
    status: 'complete' | 'cancelled' | 'error';
    error?: string;
    user: FixtureMessage;
    turns: { messages: FixtureMessage[] }[];
};

export type FixtureEvent = {
    type: string;
    message?: FixtureMessage;
    aborted?: boolean;
    stopReason?: string;
    willRetry?: boolean;
    toolCallId?: string;
    toolName?: string;
    isError?: boolean;
    args?: JsonValue;
    result?: JsonValue;
    partialResult?: JsonValue;
    durationMs?: number;
    assistantMessageEvent?: {
        type: string;
        contentIndex?: number;
        delta?: string;
        id?: string;
        toolName?: string;
        toolCall?: { id: string; name: string; arguments?: JsonValue };
    };
};

export function renderFixture(receive: (event: AgentEvent) => void, now: () => number = Date.now, sessionId = 'fixture') {
    const event = eventFactory(sessionId);
    let runNumber = 0;
    let runId = '';
    let turnId: string | undefined;
    let turnNumber = 0;
    let messageNumber = 0;
    let assistantId: string | undefined;
    let userId: string | undefined;
    let failure: string | undefined;
    const send = (data: AgentEventData) => receive(event(data, turnId, now()));
    const owner = () => (assistantId ??= `assistant-${++messageNumber}`);
    const start = () => {
        runId = `${sessionId}-run-${++runNumber}`;
        turnId = undefined;
        failure = assistantId = userId = undefined;
        send({ type: 'run.started', runId, payload: null });
    };
    const knownTools = new Map<string, { name: string; messageId: string }>();
    const registerTool = (toolCallId: string, toolName = '', args?: JsonValue) => {
        const known = knownTools.get(toolCallId);
        const messageId = known?.messageId ?? owner();
        const name = toolName || known?.name || '';
        knownTools.set(toolCallId, { name, messageId });
        send({ type: 'tool.call.ready', runId, payload: { toolCallId, messageId, toolName: name, args } });
    };

    return (input: FixtureEvent) => {
        if (input.type === 'agent_start') {
            if (!runId) start();
            return;
        }
        if (!runId) start();
        const message = input.message;
        const update = input.assistantMessageEvent;
        if (input.type === 'turn_start') {
            assistantId = undefined;
            turnId = `turn-${++turnNumber}`;
            send({ type: 'turn.started', runId, payload: { turnId } });
        } else if (input.type === 'turn_end' && turnId) {
            send({ type: 'turn.ended', runId, payload: { turnId, status: 'succeeded' } });
        } else if (message && message.role !== 'toolResult') {
            const role = message.role;
            const messageId = role === 'assistant' ? owner() : (userId ??= `user-${++messageNumber}`);
            const payload = { role, messageId };
            send({ type: 'message.started', runId, payload });
            const content = (
                typeof message.content === 'string' ? [{ type: 'text', text: message.content }] : (message.content ?? [])
            ).flatMap((part: FixtureContent, partIndex): MessagePart[] => {
                if (part.type === 'toolCall' && part.id) {
                    registerTool(part.id, part.name, part.arguments);
                    return [{ kind: 'tool_call', partIndex, toolCallId: part.id }];
                }
                if (part.type === 'thinking') return [{ kind: 'thinking_summary', partIndex, text: part.thinking ?? '' }];
                return [textPart(part.text ?? '', partIndex)];
            });
            if (input.type === 'message_end' || content.length) {
                send({ type: 'message.ended', runId, payload: { ...payload, content } });
            }
            if (input.type === 'message_end' && role === 'assistant') assistantId = undefined;
            failure = message.errorMessage ?? failure;
        } else if (update && /^(text|thinking)_(delta|start)$/.test(update.type)) {
            send({
                type: 'message.delta',
                runId,
                payload: {
                    messageId: owner(),
                    partIndex: update.contentIndex ?? 0,
                    kind: update.type.startsWith('thinking') ? 'thinking_summary' : 'text',
                    delta: update.delta ?? '',
                },
            });
        } else if (update?.type.startsWith('toolcall') && (update.id || update.toolCall)) {
            const toolCallId = update.toolCall?.id ?? update.id!;
            registerTool(toolCallId, update.toolCall?.name ?? update.toolName, update.toolCall?.arguments);
        } else if (input.toolCallId || message?.toolCallId) {
            const toolCallId = (input.toolCallId ?? message?.toolCallId)!;
            if (!knownTools.has(toolCallId) || input.args !== undefined) registerTool(toolCallId, input.toolName, input.args);
            if (input.type === 'tool_execution_start') {
                send({
                    type: 'tool.execution.started',
                    runId,
                    payload: { toolCallId, toolName: input.toolName ?? knownTools.get(toolCallId)?.name ?? '' },
                });
            } else if (input.type === 'tool_execution_update') {
                send({ type: 'tool.execution.updated', runId, payload: { toolCallId, snapshot: input.partialResult ?? null } });
            } else {
                const result = input.result ?? (typeof message?.content === 'string' ? message.content : undefined);
                send({
                    type: 'tool.execution.ended',
                    runId,
                    payload: { toolCallId, status: input.isError || message?.isError ? 'failed' : 'succeeded', result },
                });
            }
        } else if (input.type === 'done' || input.type === 'agent_settled') {
            const status: Outcome = input.aborted ? 'cancelled' : failure ? 'failed' : 'succeeded';
            send({ type: 'run.ended', runId, payload: { status, error: failure ? { message: failure } : undefined } });
            runId = '';
            knownTools.clear();
        }
    };
}

export function fixtureHistory(history: FixtureHistory[]): AgentEvent[] {
    const events: AgentEvent[] = [];
    let timestamp = 0;
    const receive = renderFixture(
        (event) => events.push(event),
        () => timestamp,
        'history',
    );
    for (const run of history) {
        timestamp = run.startedAt;
        receive({ type: 'agent_start' });
        receive({ type: 'message_end', message: run.user });
        for (const turn of run.turns) {
            receive({ type: 'turn_start' });
            for (const message of turn.messages) receive({ type: 'message_end', message });
        }
        timestamp = run.endedAt;
        if (run.status === 'error') {
            const last = events.findLast((event) => event.type === 'run.started')!;
            events.push({
                ...last,
                id: `${last.id}:failure`,
                timestamp,
                type: 'run.ended',
                runId: last.runId!,
                payload: { status: 'failed', error: { message: run.error ?? 'Failed' } },
            });
        }
        receive({ type: 'done', aborted: run.status === 'cancelled' });
    }
    return events;
}

export class RenderFixtureSession {
    private readonly chat: EventSession;
    readonly getSnapshot: EventSession['getSnapshot'];
    readonly subscribe: EventSession['subscribe'];
    readonly receive: (event: FixtureEvent) => void;

    constructor(now = Date.now) {
        this.chat = new EventSession(now);
        this.receive = renderFixture(this.chat.receive, now);
        this.getSnapshot = this.chat.getSnapshot;
        this.subscribe = this.chat.subscribe;
    }

    loadHistory(history: FixtureHistory[]): void {
        this.chat.loadHistory(fixtureHistory(history));
    }
}
