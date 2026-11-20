import { Buffer } from 'node:buffer';
import { appendFile, mkdir, open, readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ChatHistoryRun, ChatMessageEnd, ChatWireMessage } from '../../src/features/chat/model/types.ts';
import { legacySessionFile } from '../session/session-paths.ts';
import type { ChatRuntimeOutcome } from './chatRuntime.events.ts';

type Entry =
    | { type: 'start'; prompt: string; at: number }
    | { type: 'turn'; at: number }
    | { type: 'message'; message: ChatWireMessage; at: number }
    | ({ type: 'end'; at: number } & ChatRuntimeOutcome);

function messageEndMetadata(message: ChatWireMessage): ChatMessageEnd {
    const { role, timestamp, responseId, stopReason, errorMessage, toolCallId, toolName, isError, durationMs } = message;
    return { role, timestamp, responseId, stopReason, errorMessage, toolCallId, toolName, isError, durationMs };
}

async function prepareJournal(filename: string): Promise<void> {
    const file = await open(filename, 'a+', 0o600);
    try {
        const { size } = await file.stat();
        const buffer = Buffer.alloc(Math.min(size, 64 * 1024));
        let end = size;
        while (end > 0) {
            const offset = Math.max(0, end - buffer.length);
            const { bytesRead } = await file.read(buffer, 0, end - offset, offset);
            const newline = buffer.subarray(0, bytesRead).lastIndexOf(0x0a);
            if (newline >= 0) {
                const length = offset + newline + 1;
                if (length < size) await file.truncate(length);
                return;
            }
            end = offset;
        }
        if (size) await file.truncate(0);
    } finally {
        await file.close();
    }
}

export async function createChatHistory(filename: string) {
    await mkdir(dirname(filename), { recursive: true, mode: 0o700 });
    await prepareJournal(filename);
    let pending = Promise.resolve();
    const append = (archiveId: string, entry: Entry) => {
        pending = pending.catch(() => prepareJournal(filename)).then(() => {
            const line = `${JSON.stringify({ archiveId, ...entry })}\n`;
            return appendFile(filename, line, { mode: 0o600 });
        });
        return pending;
    };
    return {
        start: (archiveId: string, prompt: string) => append(archiveId, { type: 'start', prompt, at: Date.now() }),
        turn: (archiveId: string) => append(archiveId, { type: 'turn', at: Date.now() }),
        message: (archiveId: string, message: ChatWireMessage) =>
            append(archiveId, { type: 'message', message: { ...messageEndMetadata(message), content: message.content }, at: Date.now() }),
        end: (archiveId: string, result: ChatRuntimeOutcome) => append(archiveId, { type: 'end', at: Date.now(), ...result }),
    };
}

function readRuns(text: string, activeArchives?: ReadonlySet<string>, legacyId?: string): ChatHistoryRun[] {
    const lines = text.slice(0, text.lastIndexOf('\n') + 1).split('\n');
    const runs = new Map<string, ChatHistoryRun>();
    for (const line of lines) {
        if (!line) continue;
        const entry = JSON.parse(line) as Entry & { archiveId?: string };
        const archiveId = entry.archiveId ?? legacyId;
        if (!archiveId) throw new Error('Invalid chat history archive ID');
        if (activeArchives?.has(archiveId)) continue;
        if (entry.type === 'start') {
            runs.set(archiveId, {
                user: { role: 'user', content: entry.prompt },
                startedAt: entry.at,
                endedAt: entry.at,
                status: 'cancelled',
                turns: [],
            });
            continue;
        }
        const run = runs.get(archiveId);
        if (!run) throw new Error('Invalid chat history header');
        run.endedAt = Math.max(run.endedAt, entry.at);
        if (entry.type === 'turn') run.turns.push({ messages: [] });
        if (entry.type === 'message') {
            const message = entry.message;
            if (message.role === 'user') run.user = { ...message, role: 'user' };
            else {
                if (!run.turns.length) run.turns.push({ messages: [] });
                run.turns.at(-1)!.messages.push({ ...message, role: message.role });
            }
        }
        if (entry.type === 'end') {
            run.status = entry.status;
            if (entry.status === 'error') run.error = entry.error;
        }
    }
    for (const run of runs.values()) {
        if (!run.turns.length) run.turns.push({ messages: [] });
    }
    return [...runs.values()];
}

export async function readChatHistory(sessionId: string, filename: string, activeArchives?: ReadonlySet<string>): Promise<ChatHistoryRun[]> {
    const legacyFile = legacySessionFile(sessionId);
    const legacyDirectory = legacyFile.slice(0, -'.jsonl'.length);
    const files = await readdir(legacyDirectory).catch(missingAs([]));
    const runs: ChatHistoryRun[] = [];
    for (const file of files) {
        if (!file.endsWith('.jsonl') || activeArchives?.has(file.slice(0, -6))) continue;
        runs.push(...readRuns(await readFile(join(legacyDirectory, file), 'utf8'), undefined, file.slice(0, -6)));
    }
    if (legacyFile !== filename) {
        const legacyJournal = await readFile(legacyFile, 'utf8').catch(missingAs(''));
        runs.push(...readRuns(legacyJournal, activeArchives));
    }
    const journal = await readFile(filename, 'utf8').catch(missingAs(''));
    runs.push(...readRuns(journal, activeArchives));
    return runs.sort((left, right) => left.startedAt - right.startedAt);
}

function missingAs<T>(fallback: T) {
    return (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return fallback;
        throw error;
    };
}
