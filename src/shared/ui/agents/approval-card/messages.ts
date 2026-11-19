// beUI registry · registry:components/agents/approval-card/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const approvalCardMessages = {
    title: 'Approval required',
    approve: 'Approve',
    submit: 'Submit response',
    requestChanges: 'Request changes',
    reject: 'Reject',
    dismiss: 'Dismiss',
    previousQuestion: 'Previous question',
    nextQuestion: 'Next question',
    customPlaceholder: 'Add another response…',
    questionProgress: 'Question {current} of {total}',
    stepCount: '{current}/{total}',
    inputRequired: 'Input required',
    submitting: 'Submitting',
    approved: 'Approved',
    rejected: 'Rejected',
    changesRequested: 'Changes requested',
    answered: 'Response submitted',
};

export type ApprovalCardMessages = typeof approvalCardMessages;
