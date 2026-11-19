import { randomUUID } from 'node:crypto';
import { type AgentOptions, AgentSessionService } from '@wali/agent-core';
import { emit } from '~/electron/service.ts';

const options = {
    model: 'hyapi/gpt-6.1-sol',
    apikey: 'magpie',
    baseurl: 'http://127.0.0.1:3425/v1',
    provider: 'openai',
    auth: 'api-key',
    maxTokens: 350000,
    contextWindow: 450000,
    thinking: 'high',
    reasoning: true,
    protocol: 'responses',
} satisfies AgentOptions;

interface LiveSession {
    service: AgentSessionService;
    requests: Map<string, AbortController>;
}

const idleMs = 30 * 60_000;
const sessions = new Map<string, Promise<LiveSession>>();

function openSession(sessionId: string): Promise<LiveSession> {
    const opening = AgentSessionService.create({
        id: sessionId,
        stream: { send: async () => {} },
    }).then((service) => {
        void service.close(idleMs).then(remove);
        return { service, requests: new Map<string, AbortController>() };
    });
    function remove() {
        if (sessions.get(sessionId) === opening) sessions.delete(sessionId);
    }
    sessions.set(sessionId, opening);
    void opening.catch(remove);
    return opening;
}

export default {
    async send(sessionId: string, prompt: string, requestId: string = randomUUID()): Promise<string> {
        if (typeof sessionId !== 'string' || !sessionId.trim()) throw new Error('INVALID_SESSION_ID');
        if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('INVALID_PROMPT');
        if (typeof requestId !== 'string' || !requestId.trim()) throw new Error('INVALID_REQUEST_ID');

        let opening = sessions.get(sessionId) ?? openSession(sessionId);
        let session = await opening;
        while (session.service.closed) {
            if (sessions.get(sessionId) === opening) sessions.delete(sessionId);
            opening = sessions.get(sessionId) ?? openSession(sessionId);
            session = await opening;
        }
        const { service, requests } = session;
        if (requests.has(requestId)) throw new Error('DUPLICATE_REQUEST_ID');

        const controller = new AbortController();
        const identity = { sessionId, requestId };
        requests.set(requestId, controller);
        const turn = service.receive(
            { prompt, options },
            {
                signal: controller.signal,
                stream: { send: (_type, event) => emit.chatRuntime.event({ ...identity, event }) },
            },
        );
        void turn
            .then(
                () => emit.chatRuntime.event({ ...identity, status: 'complete' }),
                (cause) => {
                    if (controller.signal.aborted) return emit.chatRuntime.event({ ...identity, status: 'cancelled' });
                    const error = cause instanceof Error ? cause.message : String(cause);
                    return emit.chatRuntime.event({ ...identity, status: 'error', error });
                },
            )
            .finally(() => {
                requests.delete(requestId);
            })
            .catch((error) => console.error('[chatRuntime:event]', error));
        return requestId;
    },

    async abort(sessionId: string, requestId: string): Promise<void> {
        const session = await sessions.get(sessionId);
        session?.requests.get(requestId)?.abort();
    },
};
