import { createChatState, finishChatState, reduceChatEvent } from './events.ts';
import type { ChatEvent, ChatHistoryRun, ChatState, ChatWireMessage } from './types.ts';

/** Restore snapshots with the same reducer used by live agent events. */
export function createHistoryState(history: ChatHistoryRun[]): ChatState {
    if (!Array.isArray(history)) throw new Error('Chat history needs an array or a source adapter');
    let state = createChatState();
    for (const [runIndex, run] of history.entries()) {
        if (
            !run.turns.length ||
            run.user.role !== 'user' ||
            !Number.isFinite(run.startedAt) ||
            !Number.isFinite(run.endedAt) ||
            run.endedAt < run.startedAt ||
            !['complete', 'error', 'cancelled'].includes(run.status)
        ) {
            throw new Error(`Invalid chat history run at index ${runIndex}`);
        }
        const receive = (event: ChatEvent) => {
            state = reduceChatEvent(state, event, () => run.startedAt);
        };
        const message = (wire: ChatWireMessage, key: string) =>
            receive({
                type: 'message_end',
                message: {
                    ...wire,
                    // Every historical entry is a distinct full snapshot. Synthetic IDs
                    // also handle providers that omit IDs or reuse timestamps.
                    timestamp: undefined,
                    responseId: `history:${runIndex}:${key}`,
                },
            });
        receive({ type: 'agent_start' });
        for (const [turnIndex, turn] of run.turns.entries()) {
            receive({ type: 'turn_start' });
            if (turnIndex === 0) message(run.user, 'user');
            for (const [messageIndex, wire] of turn.messages.entries()) {
                if (wire.role !== 'assistant' && wire.role !== 'toolResult') {
                    throw new Error(`Invalid chat history message in run ${runIndex}`);
                }
                message(wire, `${turnIndex}:${messageIndex}`);
            }
            receive({ type: 'turn_end' });
        }
        if (run.status === 'error' && run.error) {
            const last = state.messages.findLastIndex((item, index) => index >= state.runStart && item.role === 'assistant');
            if (last >= 0) state.messages[last] = { ...state.messages[last], error: run.error };
        }
        state = finishChatState(state, run.status, run.error, () => run.endedAt);
    }
    return state;
}
