import { randomUUID } from 'node:crypto';
import { AgentSessionService } from '@wali/agent-core';
import { emit } from '~/electron/service.ts';
import { createChatState, reduceChatEvent } from '../../src/features/chat/model/events.ts';
import type { ChatEvent, ChatState } from '../../src/features/chat/model/types.ts';
import { resolveSessionFile } from '../session/session-paths.ts';
import { ensureSession, getSession } from '../session/session.sqlite.ts';
import { createChatContextStore } from './chat-context.ts';
import { createChatHistory, readChatHistory } from './chat-history.ts';
import { chatOptions as options } from './chat-options.ts';
import type { ChatRuntimeActivity, ChatRuntimeOutcome, ChatRuntimeSnapshot } from './chatRuntime.events.ts';

interface LiveRequest {
    controller: AbortController;
    archiveId: string;
    state: ChatState;
}

interface LiveSession {
    service: AgentSessionService;
    journal: string;
    archive: Awaited<ReturnType<typeof createChatHistory>>;
    requests: Map<string, LiveRequest>;
    revision: number;
}

const idleMs = 30 * 60_000;
const sessions = new Map<string, Promise<LiveSession>>();
let sequence = 0;
const activeSessions = new Set<string>();
let activityRevision = 0;

function readActivity(): ChatRuntimeActivity {
    return { revision: activityRevision, sessionIds: [...activeSessions] };
}

function publishActivity(sessionId: string, active: boolean): void {
    if (active) activeSessions.add(sessionId);
    else activeSessions.delete(sessionId);
    activityRevision++;
    void emit.chatRuntime.activity(readActivity()).catch((error) => console.error('[chatRuntime:activity]', error));
}

function validateSessionId(sessionId: string): void {
    if (typeof sessionId !== 'string' || !sessionId.trim()) throw new Error('INVALID_SESSION_ID');
}

function openSession(sessionId: string, prompt: string, previous?: LiveSession): Promise<LiveSession> {
    const opening = (async () => {
        const record = ensureSession(sessionId, prompt.trim().slice(0, 30));
        const journal = resolveSessionFile(sessionId, record.storage);
        const archive = previous?.journal === journal ? previous.archive : await createChatHistory(journal);
        const service = await AgentSessionService.create({
            id: sessionId,
            stream: { send: async () => {} },
            persistence: {
                contextStore: createChatContextStore(record, journal),
                initialOptions: options,
                loadLegacyMessages: async () => (await readChatHistory(sessionId, journal)).flatMap((run) => [
                    run.user,
                    ...run.turns.flatMap((turn) => turn.messages),
                ]),
            },
        });
        const session = { service, journal, archive, requests: new Map<string, LiveRequest>(), revision: 0 };
        void service.close(idleMs).then(() => {
            if (!session.requests.size) remove();
        });
        return session;
    })();
    function remove() {
        if (sessions.get(sessionId) === opening) sessions.delete(sessionId);
    }
    sessions.set(sessionId, opening);
    void opening.catch(remove);
    return opening;
}

export default {
    activity: readActivity,

    async history(sessionId: string) {
        validateSessionId(sessionId);
        return readChatHistory(sessionId, resolveSessionFile(sessionId, getSession(sessionId)?.storage));
    },

    async snapshot(sessionId: string): Promise<ChatRuntimeSnapshot> {
        validateSessionId(sessionId);
        for (;;) {
            const opening = sessions.get(sessionId);
            const session = await opening;
            const revision = session?.revision;
            const requests = [...(session?.requests ?? [])];
            const journal = session?.journal ?? resolveSessionFile(sessionId, getSession(sessionId)?.storage);
            const history = await readChatHistory(sessionId, journal, new Set(requests.map(([, request]) => request.archiveId)));
            if (sessions.get(sessionId) !== opening || session?.revision !== revision) continue;
            return { sequence, history, requests: requests.map(([requestId, { state }]) => ({ requestId, state })) };
        }
    },

    async send(sessionId: string, prompt: string, requestId: string = randomUUID()): Promise<string> {
        validateSessionId(sessionId);
        if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('INVALID_PROMPT');
        if (typeof requestId !== 'string' || !requestId.trim()) throw new Error('INVALID_REQUEST_ID');

        let opening = sessions.get(sessionId) ?? openSession(sessionId, prompt);
        let session = await opening;
        while (session.service.closed) {
            await session.service.close();
            if (sessions.get(sessionId) === opening) sessions.delete(sessionId);
            opening = sessions.get(sessionId) ?? openSession(sessionId, prompt, session);
            session = await opening;
        }
        const { service, archive, requests } = session;
        if (requests.has(requestId)) throw new Error('DUPLICATE_REQUEST_ID');

        const controller = new AbortController();
        const identity = { sessionId, requestId };
        const request = {
            controller,
            archiveId: randomUUID(),
            state: reduceChatEvent(createChatState(), { type: 'agent_start' }),
        };
        requests.set(requestId, request);
        session.revision++;
        if (requests.size === 1) publishActivity(sessionId, true);
        const removeRequest = () => {
            requests.delete(requestId);
            session.revision++;
            if (requests.size) return;
            publishActivity(sessionId, false);
            if (service.closed && sessions.get(sessionId) === opening) sessions.delete(sessionId);
        };
        const started = archive.start(request.archiveId, prompt);
        void started.catch(() => controller.abort());
        const publish = (event: ChatEvent) => {
            request.state = reduceChatEvent(request.state, event);
            return emit.chatRuntime.event({ ...identity, sequence: ++sequence, event });
        };
        const settle = async (result: ChatRuntimeOutcome) => {
            try {
                await started;
                await archive.end(request.archiveId, result);
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                result = { status: 'error', error: message };
            }
            removeRequest();
            await emit.chatRuntime.event({ ...identity, sequence: ++sequence, ...result });
        };
        const turn = service.receive(
            { prompt, options },
            {
                requestId,
                signal: controller.signal,
                async onMessageEnd(message) {
                    await started;
                    await archive.message(request.archiveId, message);
                },
                stream: {
                    send: async (_type, event) => {
                        await started;
                        if (event.type === 'turn_start') await archive.turn(request.archiveId);
                        return publish(event);
                    },
                },
            },
        );
        void turn
            .then(
                () => settle({ status: 'complete' }),
                (cause) => {
                    if (controller.signal.aborted) return settle({ status: 'cancelled' });
                    const error = cause instanceof Error ? cause.message : String(cause);
                    return settle({ status: 'error', error });
                },
            )
            .catch((error) => console.error('[chatRuntime:event]', error));
        return requestId;
    },

    async abort(sessionId: string, requestId: string): Promise<void> {
        const session = await sessions.get(sessionId);
        session?.requests.get(requestId)?.controller.abort();
    },
};
