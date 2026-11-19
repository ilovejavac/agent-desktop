// beUI registry · registry:components/agents/loading-states/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const loadingStatesMessages = {
    thinking: 'Thinking…',
    churning: 'Churning',
    inProgress: '{label}, in progress',
    reasoning: 'Reasoning',
    phraseThinking: 'Thinking',
    phraseReading: 'Reading the context',
    phraseConnecting: 'Connecting the details',
    phraseForming: 'Forming a response',
};

export type LoadingStatesMessages = typeof loadingStatesMessages;
