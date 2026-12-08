import type { AgentEventDelivery } from '@centlu/agent-core';

export type ChatRuntimeHistoryEvent = AgentEventDelivery & { resumed?: boolean };
export type ChatRuntimeEvent = AgentEventDelivery & { resumed?: boolean };
export type ChatRuntimeInputMode = 'steer' | 'aside' | 'followup';

/** 渲染层准备就绪、可交给 Agent Worker 的附件。`detail` 缺省为空字符串。 */
export type ChatAttachmentInput = {
    name: string;
    path: string;
    mime: string;
    detail?: string;
};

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

export interface ChatRuntimeTitle {
    sessionId: string;
    title: string;
}

export type Events = {
    event: ChatRuntimeEvent;
    activity: ChatRuntimeActivity;
    title: ChatRuntimeTitle;
};
