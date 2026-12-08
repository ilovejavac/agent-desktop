import type { AgentEventDelivery } from '@centlu/agent-core';

export type ChatRuntimeHistoryEvent = AgentEventDelivery & { resumed?: boolean };
export type ChatRuntimeEvent = AgentEventDelivery & { resumed?: boolean };
export type ChatRuntimeInputMode = 'steer' | 'aside' | 'followup';

export interface ChatRuntimeRun {
    runId: string;
    events: ChatRuntimeEvent[];
}

export interface ChatRuntimeSnapshot {
    history: ChatRuntimeHistoryEvent[];
    hasResumeContext: boolean;
    contextWindow: number;
    run?: ChatRuntimeRun;
}

export interface ChatRuntimeActivity {
    revision: number;
    sessionIds: string[];
}

export type Events = {
    event: ChatRuntimeEvent;
    activity: ChatRuntimeActivity;
};
