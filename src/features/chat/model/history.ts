import type { ChatRuntimeHistoryEvent } from '~/service/chat/chatRuntime.events.ts';
import { createChatState, finishChatState, reduceChatEvent, settleChatCompactions } from './events.ts';

export function createHistoryState(history: ChatRuntimeHistoryEvent[]) {
    const seen = new Set<string>();
    let state = createChatState();
    for (const event of history) {
        if (seen.has(event.id)) continue;
        seen.add(event.id);
        state = reduceChatEvent(state, event);
    }
    for (const run of state.runs) {
        if (run.status === 'running') state = finishChatState(state, 'cancelled', undefined, undefined, run.id);
    }
    return { ...state, compactions: settleChatCompactions(state.compactions) };
}
