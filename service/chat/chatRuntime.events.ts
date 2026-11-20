import type { ChatEvent, ChatHistoryRun, ChatState } from '../../src/features/chat/model/types.ts';

type Request = { sessionId: string; requestId: string; sequence: number };
export type ChatRuntimeOutcome = { status: 'complete' | 'cancelled' } | { status: 'error'; error: string };

export interface ChatRuntimeSnapshot {
    sequence: number;
    history: ChatHistoryRun[];
    requests: { requestId: string; state: ChatState }[];
}

export interface ChatRuntimeActivity {
    revision: number;
    sessionIds: string[];
}

export type Events = {
    event: Request & ({ event: ChatEvent } | ChatRuntimeOutcome);
    activity: ChatRuntimeActivity;
};
