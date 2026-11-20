import { createChatState, finishChatState, reduceChatEvent } from './events.ts';
import { createHistoryState } from './history.ts';
import type { ChatEvent, ChatEventSource, ChatHistoryRun, ChatState } from './types.ts';

/** Events apply synchronously; React observes the latest state at most once per frame. */
export class ChatSession {
    constructor(private readonly now: () => number = Date.now) {}

    private state = createChatState();
    private listeners = new Set<() => void>();
    private controller?: AbortController;
    private historyLoad?: Promise<void>;
    private historyLoaded = false;
    private scheduled = false;

    getSnapshot = (): ChatState => this.state;
    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    restoreHistory = (load: () => Promise<ChatHistoryRun[]>, refresh = false): Promise<void> => {
        if (this.controller || this.state.status === 'running') return Promise.resolve();
        if (this.historyLoad) return this.historyLoad;
        if (!refresh && (this.historyLoaded || this.state.runs.length || this.state.messages.length)) return Promise.resolve();
        const previous = this.state;
        this.historyLoad = Promise.resolve()
            .then(load)
            .then((history) => {
                if (this.state !== previous || this.controller) return;
                this.publish(createHistoryState(history));
                this.historyLoaded = true;
            })
            .finally(() => {
                this.historyLoad = undefined;
            });
        return this.historyLoad;
    };

    publish(state: ChatState): void {
        if (state === this.state) return;
        this.state = state;
        if (this.scheduled || !this.listeners.size) return;
        this.scheduled = true;
        const notify = () => {
            this.scheduled = false;
            for (const listener of [...this.listeners]) listener();
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(notify);
        else queueMicrotask(notify);
    }

    /** Also usable directly from an existing task subscription: job.events.event(chat.receive). */
    receive = (event: ChatEvent): void => {
        this.publish(reduceChatEvent(this.state, event, this.now));
    };

    /** Initialize an empty session once; subsequent live events append normally. */
    loadHistory: {
        (history: ChatHistoryRun[]): void;
        <T>(data: T, adapt: (data: T) => ChatHistoryRun[]): void;
    } = <T>(data: T, adapt?: (data: T) => ChatHistoryRun[]): void => {
        if (this.controller || this.state.runs.length || this.state.messages.length) {
            throw new Error('Chat history can only be loaded into an empty session');
        }
        this.publish(createHistoryState(adapt ? adapt(data) : (data as unknown as ChatHistoryRun[])));
    };

    run = async (source: ChatEventSource): Promise<void> => {
        if (this.controller) return;
        const controller = (this.controller = new AbortController());
        this.receive({ type: 'agent_start' });
        try {
            await source((event) => {
                if (!controller.signal.aborted) this.receive(event);
            }, controller.signal);
            this.publish(finishChatState(this.state, controller.signal.aborted ? 'cancelled' : 'complete', undefined, this.now));
        } catch (cause) {
            this.publish(
                finishChatState(
                    this.state,
                    controller.signal.aborted ? 'cancelled' : 'error',
                    controller.signal.aborted ? undefined : cause instanceof Error ? cause.message : String(cause),
                    this.now,
                ),
            );
        } finally {
            this.controller = undefined;
        }
    };

    stop = (): void => {
        this.controller?.abort();
    };
}

// UI subscriptions come and go; switching pages does not stop an agent/task.
const sessions = new Map<string, ChatSession>();
export function getChatSession(id: string): ChatSession {
    let session = sessions.get(id);
    if (!session) {
        session = new ChatSession();
        sessions.set(id, session);
    }
    return session;
}
