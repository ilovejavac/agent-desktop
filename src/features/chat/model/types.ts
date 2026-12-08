import type { AgentEventDelivery, MessageUsage, Outcome } from '@centlu/agent-core';

export type ChatStatus = 'idle' | 'running' | 'complete' | 'error' | 'cancelled';
export type ChatBlockStatus = 'streaming' | 'complete' | 'error' | 'cancelled';
export type ChatActivity =
    | {
          phase:
              | 'preparing'
              | 'thinking'
              | 'tool-pending'
              | 'preparing-answer'
              | 'answering'
              | 'finishing'
              | 'paused'
              | 'awaiting'
              | 'compacting';
      }
    | { phase: 'retrying'; attempt: number; maxAttempts: number; delayMs: number; error: string }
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
    seq?: number;
    toolCallId: string;
    name: string;
    arguments?: unknown;
    argumentsText: string;
    output: string;
    status: 'pending' | 'running' | 'success' | 'error' | 'cancelled';
    completionOrder?: number;
    durationMs?: number;
}

export interface ChatImageBlock {
    type: 'image';
    index: number;
    data: string;
    mimeType: string;
}

export type ChatBlock = ChatTextBlock | ChatToolBlock | ChatImageBlock;
export type ChatUsage = MessageUsage;

export interface ChatMessage {
    id: string;
    runId: string;
    wireId?: string;
    seq?: number;
    timestamp?: number;
    role: 'user' | 'assistant' | 'system';
    turn: number;
    blocks: ChatBlock[];
    originalText?: string;
    status: ChatBlockStatus;
    hasFullContent?: boolean;
    usage?: ChatUsage;
    error?: string;
}

export type ChatCompaction =
    | (Extract<AgentEventDelivery, { type: 'context.compaction.started' }> & { missingEnd?: true })
    | (Extract<AgentEventDelivery, { type: 'context.compaction.ended' }> & { startedSeq?: number });

export interface ChatState {
    messages: ChatMessage[];
    runs: ChatRun[];
    status: ChatStatus;
    canResume?: boolean;
    contextWindow?: number;
    contextUsage?: { usage: ChatUsage; timestamp: number; seq: number };
    error?: string;
    turn: number;
    unattachedTools: Record<string, ChatToolBlock>;
    compactions: Record<string, ChatCompaction>;
    toolCompletionSequence?: number;
    activity?: ChatActivity;
}

/** Run event timestamps cover the entire agent process, including tools and retries. */
export interface ChatRun {
    id: string;
    startedAt: number;
    resumed?: boolean;
    endedAt?: number;
    status: Exclude<ChatStatus, 'idle'>;
    paused?: boolean;
    turns: { id: string; index: number; status?: Outcome }[];
}

/** Resolves when the source ends; callbacks must apply events synchronously. */
export type ChatEventSource = (receive: (event: AgentEventDelivery) => void, signal: AbortSignal) => Promise<void>;

export type ChatSourceFactory = (prompt: string, session: string) => ChatEventSource;
