import type { ChatMessage, ChatState } from './types.ts';

export function hasAssistantText(messages: readonly ChatMessage[]): boolean {
    return messages.some((message) => message.role === 'assistant' && message.blocks.some(
        (block) => block.type === 'text' && block.text.trim().length > 0,
    ));
}

export function isLatestRunResumable({ runs, messages }: ChatState): boolean {
    const latest = runs.at(-1);
    return !!latest && (latest.status === 'cancelled' || latest.status === 'error') &&
        !hasAssistantText(messages.filter(({ runId }) => runId === latest.id));
}
