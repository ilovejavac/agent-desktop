import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import type { ModelProfile, ModelSelection } from './model.model.ts';

const DEFAULT_MODEL_KEY = 'default_model_id';
const SELECTED_MODEL_KEY = 'selected_model_id';
const SELECTED_THINKING_KEY = 'selected_thinking_level';

let connection: Database | undefined;
let connectionPath: string | undefined;

export function closeModelStorage(): void {
    connection?.close();
    connection = undefined;
    connectionPath = undefined;
}

function database(): Database {
    const filename = process.env.WALI_DATABASE_PATH;
    if (!filename) throw new Error('[model] WALI_DATABASE_PATH is not configured');
    if (connection && connectionPath === filename) return connection;
    closeModelStorage();
    mkdirSync(path.dirname(filename), { recursive: true });
    const opened = new Database(filename);
    try {
        opened.run('PRAGMA busy_timeout = 5000');
        opened.run(`CREATE TABLE IF NOT EXISTS model_profiles (
            model_id TEXT PRIMARY KEY,
            config TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        ) STRICT`);
        opened.run(`CREATE TABLE IF NOT EXISTS model_preferences (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        ) STRICT`);
    } catch (error) {
        opened.close();
        throw error;
    }
    connection = opened;
    connectionPath = filename;
    return opened;
}

function getPreference(key: string): string | undefined {
    return database().query<{ value: string }, [string]>('SELECT value FROM model_preferences WHERE key = ?').get(key)?.value;
}

function setPreference(key: string, value: string): void {
    database().run('INSERT INTO model_preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
        key,
        value,
    ]);
}

export function listModelProfiles(): ModelProfile[] {
    return database()
        .query<{ config: string }, []>('SELECT config FROM model_profiles ORDER BY created_at, model_id')
        .all()
        .map((row) => JSON.parse(row.config) as ModelProfile);
}

export function getModelProfile(modelId: string): ModelProfile | undefined {
    const row = database().query<{ config: string }, [string]>('SELECT config FROM model_profiles WHERE model_id = ?').get(modelId);
    return row ? (JSON.parse(row.config) as ModelProfile) : undefined;
}

export function saveModelProfile(profile: ModelProfile): void {
    const now = Date.now();
    database().run(
        `INSERT INTO model_profiles (model_id, config, created_at, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(model_id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at`,
        [profile.modelId, JSON.stringify(profile), now, now],
    );
}

export function removeModelProfile(modelId: string): void {
    database().run('DELETE FROM model_profiles WHERE model_id = ?', [modelId]);
}

export function getDefaultModelId(): string | undefined {
    const profiles = listModelProfiles();
    if (profiles.length === 0) return undefined;
    const selected = getPreference(DEFAULT_MODEL_KEY);
    return profiles.some(({ modelId }) => modelId === selected) ? selected : profiles[0].modelId;
}

export function getModelSelection(): ModelSelection | undefined {
    const profiles = listModelProfiles();
    if (profiles.length === 0) return undefined;
    const selectedId = getPreference(SELECTED_MODEL_KEY);
    const selected = profiles.find((profile) => profile.modelId === selectedId) ?? profiles[0];
    const thinkingLevel = getPreference(SELECTED_THINKING_KEY);
    return {
        modelId: selected.modelId,
        thinkingLevel:
            thinkingLevel && ['none', 'low', 'medium', 'high', 'xHigh', 'max', 'ultra'].includes(thinkingLevel)
                ? (thinkingLevel as ModelSelection['thinkingLevel'])
                : selected.thinkingLevel,
    };
}

export function setDefaultModelId(modelId: string): void {
    setPreference(DEFAULT_MODEL_KEY, modelId);
}

export function setModelSelection(selection: ModelSelection): void {
    setPreference(SELECTED_MODEL_KEY, selection.modelId);
    setPreference(SELECTED_THINKING_KEY, selection.thinkingLevel);
}

export function ensureModelStorage(): void {
    const legacy = getModelProfile('local-deepseek');
    if (legacy?.apiKey === 'magpie' && legacy.baseurl === 'http://127.0.0.1:3425' && legacy.model === 'group/deepseek-falsh') {
        const selectedLegacy = getPreference(SELECTED_MODEL_KEY) === legacy.modelId;
        removeModelProfile(legacy.modelId);
        database().run('DELETE FROM model_preferences WHERE key IN (?, ?) AND value = ?', [
            DEFAULT_MODEL_KEY,
            SELECTED_MODEL_KEY,
            legacy.modelId,
        ]);
        if (selectedLegacy) database().run('DELETE FROM model_preferences WHERE key = ?', [SELECTED_THINKING_KEY]);
    }

    const profiles = listModelProfiles();
    if (profiles.length === 0) return;

    const defaultId = getPreference(DEFAULT_MODEL_KEY);
    if (!defaultId || !profiles.some((profile) => profile.modelId === defaultId)) setDefaultModelId(profiles[0].modelId);
    const selection = getModelSelection();
    if (!selection || !profiles.some((profile) => profile.modelId === selection.modelId)) {
        const fallback = profiles.find((profile) => profile.modelId === getDefaultModelId()) ?? profiles[0];
        setModelSelection({ modelId: fallback.modelId, thinkingLevel: fallback.thinkingLevel });
    }
}
