import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';

export function storageKey(id: string): string {
    return createHash('sha256').update(id).digest('hex');
}

export function sessionStorageRoot(): string {
    const root = process.env.WALI_JSON_DATA_DIR;
    if (!root) throw new Error('[session] WALI_JSON_DATA_DIR is not configured');
    return root;
}

export function newSessionFile(id: string): string {
    const date = new Date();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return join(sessionStorageRoot(), 'sessions', String(date.getFullYear()), month, day, `${storageKey(id)}.jsonl`);
}

export function legacySessionFile(id: string): string {
    return join(sessionStorageRoot(), 'chat-history', `${storageKey(id)}.jsonl`);
}

export function resolveSessionFile(id: string, storedPath?: string): string {
    if (storedPath) {
        const parts = relative(join(sessionStorageRoot(), 'sessions'), storedPath).split(sep);
        if (parts.length === 4 && /^\d{4}$/.test(parts[0]) && /^\d{2}$/.test(parts[1]) && /^\d{2}$/.test(parts[2]) &&
            parts[3] === `${storageKey(id)}.jsonl`) {
            return join(sessionStorageRoot(), 'sessions', ...parts);
        }
    }
    return legacySessionFile(id);
}

export function legacyContextFile(id: string): string {
    return join(sessionStorageRoot(), 'chat-context', `${storageKey(id)}.jsonl`);
}
