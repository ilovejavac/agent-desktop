import type { ChatEvent } from '@wali/agent-core';

type Request = { sessionId: string; requestId: string };

export type Events = {
    event: Request & ({ event: ChatEvent } | { status: 'complete' | 'cancelled' } | { status: 'error'; error: string });
};
