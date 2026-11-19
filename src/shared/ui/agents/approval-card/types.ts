// beUI registry · registry:components/agents/approval-card/types.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import type { ReactNode } from 'react';
import type { ApprovalCardMessages } from '@/shared/ui/agents/approval-card/messages.ts';

export type ApprovalCardStatus = 'pending' | 'submitting' | 'approved' | 'rejected' | 'changes-requested' | 'answered';

export interface ApprovalCardOption {
    value: string;
    label: string;
    /** Plain supporting text rendered under the label. */
    description?: string;
    disabled?: boolean;
}

export interface ApprovalCardQuestion {
    id: string;
    title: ReactNode;
    description?: ReactNode;
    options?: ApprovalCardOption[];
    multiple?: boolean;
    autoAdvance?: boolean;
    allowCustom?: boolean;
    customPlaceholder?: string;
}

export interface ApprovalCardAnswer {
    selected: string[];
    custom?: string;
}

export type ApprovalCardAnswers = Record<string, ApprovalCardAnswer>;

export interface ApprovalCardProps {
    title?: ReactNode;
    description?: ReactNode;
    children?: ReactNode;
    questions?: ApprovalCardQuestion[];
    status?: ApprovalCardStatus;
    answers?: ApprovalCardAnswers;
    defaultAnswers?: ApprovalCardAnswers;
    onAnswersChange?: (answers: ApprovalCardAnswers) => void;
    step?: number;
    defaultStep?: number;
    onStepChange?: (step: number) => void;
    onSubmit?: (answers: ApprovalCardAnswers) => void;
    onApprove?: () => void;
    onReject?: () => void;
    onRequestChanges?: () => void;
    onDismiss?: () => void;
    approveLabel?: ReactNode;
    submitLabel?: ReactNode;
    result?: ReactNode;
    /** Override any built-in string. */
    labels?: Partial<ApprovalCardMessages>;
    className?: string;
}
