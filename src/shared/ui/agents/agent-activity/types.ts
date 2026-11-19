// beUI registry · registry:components/agents/agent-activity/types.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ReactNode } from 'react';
import type { AgentActivityMessages } from '@/shared/ui/agents/agent-activity/messages.ts';

export type AgentActivityStatus = 'working' | 'complete';
export type AgentStepStatus = 'pending' | 'active' | 'complete';

export interface AgentActivityStep {
    id: string;
    type: 'step';
    label: ReactNode;
    status?: AgentStepStatus;
    meta?: ReactNode;
}

export interface AgentActivityText {
    id: string;
    type: 'text';
    content: ReactNode;
}

export interface AgentSearchResult {
    id: string;
    title: ReactNode;
    domain?: ReactNode;
    url?: string;
    icon?: ReactNode;
}

export interface AgentActivitySearch {
    id: string;
    type: 'search';
    query: ReactNode;
    results?: AgentSearchResult[];
    moreCount?: number;
}

export interface AgentActivityTool {
    id: string;
    type: 'tool';
    action: 'read' | 'edit' | 'run' | (string & {});
    target: ReactNode;
    additions?: number;
    deletions?: number;
}

export type AgentTraceKind = 'thinking' | 'message' | 'write' | 'run' | 'read' | (string & {});

export interface AgentActivityTrace {
    id: string;
    type: 'trace';
    kind: AgentTraceKind;
    label: ReactNode;
    detail?: ReactNode;
    icon?: ReactNode;
}

export type AgentActivityItem = AgentActivityStep | AgentActivityText | AgentActivitySearch | AgentActivityTool | AgentActivityTrace;

export type AgentActivityContentType = AgentActivityItem['type'] | 'mixed';

export interface AgentActivityProps {
    /** Chronological activity entries. Append or update items as events stream. */
    items: AgentActivityItem[];
    /** Expected activity kind before the first streamed item arrives. */
    contentType?: AgentActivityContentType;
    /** Current run phase. Active runs always stay expanded. */
    status?: AgentActivityStatus;
    /** Elapsed run time, in seconds. Used by the step-only summary. */
    duration?: number;
    /** Controlled expanded state used after the run completes. */
    open?: boolean;
    /** Initial expanded state used after the run completes. */
    defaultOpen?: boolean;
    /** Called when the completed activity disclosure changes state. */
    onOpenChange?: (open: boolean) => void;
    /** Collapse uncontrolled disclosures when status changes from working to complete. */
    collapseOnComplete?: boolean;
    /** Smoothly resize and fold the content viewport. */
    animateHeight?: boolean;
    /** Optional label shown while the run is active. */
    activeLabel?: ReactNode;
    /** Optional completed summary. Derived from the item types by default. */
    summary?: ReactNode;
    /** Optional renderer for the contents of the active status row. */
    renderWorkingStatus?: (context: { label: ReactNode; duration: number }) => ReactNode;
    /** Optional renderer for the contents before the built-in disclosure chevron. */
    renderCompletedStatus?: (context: { summary: ReactNode; duration: number }) => ReactNode;
    /** Maximum visible activity height before the stream begins gliding. */
    maxHeight?: number;
    /** Override any built-in string. Pick `One`/`Other` keys by count; `{count}`, `{duration}`, `{seconds}` and `{minutes}` fill the matching messages. */
    labels?: Partial<AgentActivityMessages>;
    className?: string;
    contentClassName?: string;
}
