import { join } from 'node:path';

export function validateSessionId(id: string): void {
    if (typeof id !== 'string' || !id || id.length > 128 || /[^a-z0-9_-]/.test(id)) {
        throw new Error('INVALID_SESSION_ID');
    }
}

export function sessionStorageDirectory(): string {
    const root = process.env.WALI_JSON_DATA_DIR;
    if (!root) throw new Error('[session] WALI_JSON_DATA_DIR is not configured');
    return join(root, 'sessions');
}

export function sessionHistoryFile(id: string): string {
    validateSessionId(id);
    return join(sessionStorageDirectory(), `rollout-${id}.jsonl`);
}
