import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { closeModelStorage } from '../service/model/model.sqlite.ts';
import model from '../service/model/model.worker.ts';

test('model discovery uses each protocol endpoint and returns upstream capabilities without credentials', async () => {
    const previousFetch = globalThis.fetch;
    const requests: { url: URL; headers: Headers }[] = [];
    const profiles = [
        {
            protocol: 'openai-responses' as const,
            baseurl: 'https://api.example.com/v1',
            endpoint: 'https://api.example.com/v1/models',
            authorization: ['authorization', 'Bearer test-secret'],
        },
        {
            protocol: 'anthropic-messages' as const,
            baseurl: 'https://api.anthropic.com/v1',
            endpoint: 'https://api.anthropic.com/v1/models?limit=1000',
            authorization: ['x-api-key', 'test-secret'],
        },
        {
            protocol: 'google-generative-ai' as const,
            baseurl: 'https://generativelanguage.googleapis.com/v1beta',
            endpoint: 'https://generativelanguage.googleapis.com/v1beta/models?key=test-secret',
            authorization: ['query-key', 'test-secret'],
        },
        {
            protocol: 'azure-openai-responses' as const,
            baseurl: 'https://resource.openai.azure.com/openai/deployments/test-deployment',
            endpoint: 'https://resource.openai.azure.com/openai/deployments?api-version=2023-05-15',
            authorization: ['api-key', 'test-secret'],
        },
    ];
    globalThis.fetch = (async (input, init) => {
        const url = input instanceof URL ? input : new URL(String(input));
        requests.push({ url, headers: new Headers(init?.headers) });
        const isGoogle = url.hostname === 'generativelanguage.googleapis.com';
        return Response.json({
            [isGoogle ? 'models' : 'data']: [
                isGoogle
                    ? { name: 'models/gemini-test', displayName: 'Gemini test', inputTokenLimit: 1048576, outputTokenLimit: 8192 }
                    : {
                          id: 'provider-model',
                          display_name: 'Provider model',
                          context_length: 64000,
                          max_completion_tokens: 4096,
                          reasoning_effort_levels: ['low', 'high'],
                          capabilities: { image_input: true, reasoning: true },
                      },
            ],
        });
    }) as typeof fetch;
    try {
        for (const profile of profiles) {
            const result = await model.discover({
                protocol: profile.protocol,
                baseurl: profile.baseurl,
                apiKey: 'test-secret',
            });
            expect(result).toHaveLength(1);
            expect(JSON.stringify(result)).not.toContain('test-secret');
            const request = requests.at(-1)!;
            expect(request.url.toString()).toBe(profile.endpoint);
            if (profile.authorization[0] === 'query-key') {
                expect(request.url.searchParams.get('key')).toBe(profile.authorization[1]);
            } else {
                expect(request.headers.get(profile.authorization[0])).toBe(profile.authorization[1]);
            }
            if (profile.protocol === 'google-generative-ai') {
                expect(result[0]).toMatchObject({ id: 'gemini-test', contextWindow: 1048576, maxTokens: 8192 });
            } else {
                expect(result[0]).toMatchObject({
                    id: 'provider-model',
                    contextWindow: 64000,
                    maxTokens: 4096,
                    thinkingLevels: ['low', 'high'],
                    input: ['text', 'image'],
                    reasoning: true,
                });
            }
        }
    } finally {
        globalThis.fetch = previousFetch;
    }
});

test('model discovery reads OpenRouter-style modality and reasoning metadata', async () => {
    const previousFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
        Response.json({
            data: [
                {
                    id: 'group/deepseek',
                    architecture: { input_modalities: ['text', 'image'] },
                    supported_parameters: ['tools', 'reasoning'],
                },
                {
                    id: 'group/plain',
                    architecture: { input_modalities: ['text'] },
                    supported_parameters: ['tools'],
                },
                { id: 'group/unknown' },
            ],
        })) as unknown as typeof fetch;
    try {
        const result = await model.discover({
            protocol: 'openai-responses',
            baseurl: 'https://gateway.example.com/v1',
            apiKey: 'test-secret',
        });
        expect(result.find(({ id }) => id === 'group/deepseek')).toMatchObject({ input: ['text', 'image'], reasoning: true });
        expect(result.find(({ id }) => id === 'group/plain')).toMatchObject({ input: ['text'] });
        expect(result.find(({ id }) => id === 'group/plain')).not.toHaveProperty('reasoning');
        expect(result.find(({ id }) => id === 'group/unknown')).not.toHaveProperty('input');
        expect(result.find(({ id }) => id === 'group/unknown')).not.toHaveProperty('reasoning');
    } finally {
        globalThis.fetch = previousFetch;
    }
});

test('model profiles persist secrets privately and expose only model selection metadata', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wali-model-config-'));
    const previousPath = process.env.WALI_DATABASE_PATH;
    process.env.WALI_DATABASE_PATH = join(directory, 'wali.sqlite3');
    try {
        const first = model.catalog();
        expect(first.profiles).toHaveLength(0);
        expect(first.choices).toHaveLength(0);
        expect(first.defaultModelId).toBeUndefined();
        expect(first.selection).toBeUndefined();

        const second = model.save({
            modelId: 'first-model',
            name: 'First model',
            protocol: 'openai-responses',
            baseurl: 'https://api.example.com/v1',
            model: 'first-model-id',
            contextWindow: 128000,
            contextWindowLimit: 1000000,
            maxTokens: 8192,
            thinkingLevel: 'high',
            input: ['text'],
            reasoning: false,
            cwd: process.cwd(),
            apiKey: 'first-secret',
        });
        const profile = second.profiles[0];
        expect(profile.apiKeyConfigured).toBe(true);
        expect(profile.contextWindowLimit).toBe(1000000);
        expect(profile).toMatchObject({ input: ['text'], reasoning: false });
        expect(profile).not.toHaveProperty('apiKey');
        expect(second.defaultModelId).toBe(profile.modelId);
        expect(second.selection?.modelId).toBe(profile.modelId);
        expect(second.choices[0]).toEqual({
            modelId: profile.modelId,
            name: profile.name,
            thinkingLevel: profile.thinkingLevel,
            contextWindow: profile.contextWindow,
            input: ['text'],
            reasoning: false,
        });

        const reducedContext = model.save({
            modelId: profile.modelId,
            name: profile.name,
            protocol: profile.protocol,
            baseurl: profile.baseurl,
            model: profile.model,
            contextWindow: 512000,
            contextWindowLimit: 1000000,
            maxTokens: 8192,
            thinkingLevel: profile.thinkingLevel,
            cwd: profile.cwd,
        });
        expect(reducedContext.profiles[0]).toMatchObject({ contextWindow: 512000, contextWindowLimit: 1000000 });
        expect(reducedContext.profiles[0]).not.toHaveProperty('input');
        expect(reducedContext.profiles[0]).not.toHaveProperty('reasoning');

        const third = model.save({
            modelId: 'alternate',
            name: 'Alternate',
            protocol: profile.protocol,
            baseurl: 'https://api.example.com/v1/',
            model: 'example-model',
            contextWindow: 64000,
            contextWindowLimit: 64000,
            maxTokens: 8000,
            thinkingLevel: 'medium',
            input: ['text', 'image'],
            reasoning: true,
            cwd: profile.cwd,
            apiKey: 'test-secret',
        });

        expect(third.profiles.find(({ modelId }) => modelId === 'alternate')).toMatchObject({
            modelId: 'alternate',
            baseurl: 'https://api.example.com/v1',
            apiKeyConfigured: true,
        });
        expect(JSON.stringify(third)).not.toContain('test-secret');

        const chooser = model.chooser();
        expect(Object.keys(chooser.choices.find(({ modelId }) => modelId === 'alternate')!).sort()).toEqual([
            'contextWindow',
            'input',
            'modelId',
            'name',
            'reasoning',
            'thinkingLevel',
        ]);
        expect(JSON.stringify(chooser)).not.toContain('api.example.com');
        expect(JSON.stringify(chooser)).not.toContain('test-secret');

        const selected = model.select({ modelId: 'alternate', thinkingLevel: 'xHigh' });
        expect(selected.selection).toEqual({ modelId: 'alternate', thinkingLevel: 'xHigh' });
        const defaulted = model.setDefault('alternate');
        expect(defaulted.defaultModelId).toBe('alternate');
        expect(defaulted.selection).toEqual({ modelId: 'alternate', thinkingLevel: 'medium' });
        const removed = model.remove('alternate');
        expect(removed.profiles).toHaveLength(1);
        expect(removed.selection.modelId).toBe(removed.profiles[0].modelId);
    } finally {
        closeModelStorage();
        if (previousPath === undefined) delete process.env.WALI_DATABASE_PATH;
        else process.env.WALI_DATABASE_PATH = previousPath;
        await rm(directory, { recursive: true, force: true });
    }
});

test('model storage removes the exact old local profile instead of restoring it as a default', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'wali-model-legacy-'));
    const previousPath = process.env.WALI_DATABASE_PATH;
    const filename = join(directory, 'wali.sqlite3');
    process.env.WALI_DATABASE_PATH = filename;
    const database = new Database(filename);
    database.run(`CREATE TABLE model_profiles (
        model_id TEXT PRIMARY KEY,
        config TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    ) STRICT`);
    database.run(`CREATE TABLE model_preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT`);
    const legacy = {
        modelId: 'local-deepseek',
        name: 'DeepSeek Local',
        cwd: '/Users/lucheng/project/dev/common-lib',
        baseurl: 'http://127.0.0.1:3425',
        protocol: 'openai-responses',
        model: 'group/deepseek-falsh',
        contextWindow: 450000,
        maxTokens: 128000,
        thinkingLevel: 'high',
        apiKey: 'magpie',
    };
    database.run('INSERT INTO model_profiles VALUES (?, ?, ?, ?)', ['local-deepseek', JSON.stringify(legacy), Date.now(), Date.now()]);
    database.run('INSERT INTO model_preferences VALUES (?, ?)', ['default_model_id', 'local-deepseek']);
    database.run('INSERT INTO model_preferences VALUES (?, ?)', ['selected_model_id', 'local-deepseek']);
    database.run('INSERT INTO model_preferences VALUES (?, ?)', ['selected_thinking_level', 'high']);
    database.close();
    try {
        expect(model.catalog()).toMatchObject({ profiles: [], choices: [], defaultModelId: undefined, selection: undefined });
    } finally {
        closeModelStorage();
        if (previousPath === undefined) delete process.env.WALI_DATABASE_PATH;
        else process.env.WALI_DATABASE_PATH = previousPath;
        await rm(directory, { recursive: true, force: true });
    }
});
