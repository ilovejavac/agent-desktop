import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import type { AgentContextStore } from '@wali/agent-core';
import type { SessionStore } from '../session/session.model.ts';
import { legacyContextFile, storageKey } from '../session/session-paths.ts';
import { updateCompactionRequest } from '../session/session.sqlite.ts';

async function readOptional(filename: string): Promise<string | undefined> {
    try {
        return await readFile(filename, 'utf8');
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
}

export function createChatContextStore(session: SessionStore, journal: string): AgentContextStore {
    const base = journal.slice(0, -'.jsonl'.length);
    const checkpointFile = (requestid: string | null) => `${base}.context${requestid ? `.${storageKey(requestid)}` : ''}.jsonl`;
    let current = session.requestid;
    return {
        async load() {
            const filename = checkpointFile(current);
            if (current !== null) return readFile(filename, 'utf8');
            return (await readOptional(filename)) ?? readOptional(legacyContextFile(session.id));
        },
        async save(_sessionId, checkpoint, requestId) {
            const next = requestId ?? current;
            const filename = checkpointFile(next);
            const temporary = `${filename}.${randomUUID()}.tmp`;
            try {
                await writeFile(temporary, checkpoint, { encoding: 'utf8', mode: 0o600, flag: 'wx', flush: true });
                await rename(temporary, filename);
            } finally {
                await rm(temporary, { force: true });
            }
            if (next !== null && next !== current) {
                const previous = checkpointFile(current);
                const indexed = updateCompactionRequest(session.id, session.storage, next);
                current = next;
                if (indexed) await rm(previous, { force: true }).catch((error) => console.error('[chatRuntime:checkpoint]', error));
            }
        },
    };
}
