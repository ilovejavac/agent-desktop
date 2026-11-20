import type { ChatEvent, ChatWireMessage } from '@wali/agent-core';

export type {
    ChatAssistantMessageEventType,
    ChatContent,
    ChatContentType,
    ChatEvent,
    ChatEventType,
    ChatMessageEnd,
    ChatMessageRole,
    ChatStopReason,
    ChatToolCall,
    ChatToolResult,
    ChatWireMessage,
} from '@wali/agent-core';

export type ChatStatus = 'idle' | 'running' | 'complete' | 'error' | 'cancelled';
export type ChatBlockStatus = 'streaming' | 'complete' | 'error' | 'cancelled';
export type ChatActivity =
    | { phase: 'preparing' | 'thinking' | 'tool-pending' | 'preparing-answer' | 'answering' | 'finishing' | 'retrying' }
    | { phase: 'tool'; toolName: string };

export interface ChatTextBlock {
    type: 'thinking' | 'text';
    index: number;
    text: string;
    status: ChatBlockStatus;
}

export interface ChatToolBlock {
    type: 'tool';
    index: number;
    toolCallId: string;
    name: string;
    arguments?: unknown;
    argumentsText: string;
    output: string;
    status: 'pending' | 'running' | 'success' | 'error' | 'cancelled';
    completionOrder?: number;
    durationMs?: number;
}

export type ChatBlock = ChatTextBlock | ChatToolBlock;
export interface ChatMessage {
    id: string;
    wireId?: string;
    role: 'user' | 'assistant';
    turn: number;
    blocks: ChatBlock[];
    status: ChatBlockStatus;
    error?: string;
}

export interface ChatState {
    messages: ChatMessage[];
    runs: ChatRun[];
    status: ChatStatus;
    error?: string;
    turn: number;
    nextMessage: number;
    runStart: number;
    toolCompletionSequence?: number;
    activeMessageId?: string;
    activity?: ChatActivity;
}

/** Receipt times cover the entire agent process, including tools and retries. */
export interface ChatRun {
    startMessage: number;
    startedAt: number;
    endedAt?: number;
    status: Exclude<ChatStatus, 'idle'>;
}

/** One completed user request, containing all model turns in chronological order. */
export interface ChatHistoryRun {
    startedAt: number;
    endedAt: number;
    status: 'complete' | 'error' | 'cancelled';
    user: ChatWireMessage & { role: 'user' };
    turns: {
        /** Complete snapshots, including toolResult messages, in their original order. */
        messages: (ChatWireMessage & { role: 'assistant' | 'toolResult' })[];
    }[];
    error?: string;
}

/** Resolves when the source ends; callbacks must apply events synchronously. */
export type ChatEventSource = (receive: (event: ChatEvent) => void, signal: AbortSignal) => Promise<void>;

export type ChatSourceFactory = (prompt: string, session: string) => ChatEventSource;
