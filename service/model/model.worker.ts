import { homedir } from 'node:os';
import type {
    ModelCatalog,
    ModelChoice,
    ModelChooser,
    ModelDiscoveryInput,
    DiscoveredModel,
    ModelInputModality,
    ModelProfile,
    ModelProfileInput,
    ModelProfileView,
    ModelSelection,
} from './model.model.ts';
import { isModelInputModality, isThinkingLevel, TURN_PROTOCOLS } from './model.model.ts';
import {
    ensureModelStorage,
    getDefaultModelId,
    getModelProfile,
    getModelSelection,
    listModelProfiles,
    removeModelProfile,
    saveModelProfile,
    setDefaultModelId,
    setModelSelection,
} from './model.sqlite.ts';

function normalizedProfile(input: ModelProfileInput, previous?: ModelProfile): ModelProfile {
    if (!input || typeof input !== 'object') throw new Error('INVALID_MODEL_PROFILE');
    const modelId = input.modelId?.trim();
    const name = input.name?.trim();
    const model = input.model?.trim();
    const baseurl = input.baseurl?.trim().replace(/\/+$/, '') ?? '';
    const cwd = input.cwd?.trim();
    if (!modelId || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(modelId)) throw new Error('模型 ID 只能包含字母、数字、点、下划线和连字符');
    if (!name || name.length > 100) throw new Error('模型名称不能为空且不能超过 100 个字符');
    if (!model || model.length > 200) throw new Error('Model ID 不能为空且不能超过 200 个字符');
    if (!cwd || cwd.length > 2048) throw new Error('工作目录不能为空');
    if (!TURN_PROTOCOLS.includes(input.protocol)) throw new Error('不支持的 API 协议');
    if (!isThinkingLevel(input.thinkingLevel)) throw new Error('无效的思考强度');
    const thinkingLevels = input.thinkingLevels?.length
        ? Array.from(
              new Set(
                  input.thinkingLevels.map((level) => {
                      if (!isThinkingLevel(level)) throw new Error('无效的模型思考强度');
                      return level;
                  }),
              ),
          )
        : undefined;
    const inputModalities = normalizeProfileInput(input.input);
    const reasoning = input.reasoning === undefined ? undefined : input.reasoning;
    if (reasoning !== undefined && typeof reasoning !== 'boolean') throw new Error('无效的推理支持标记');
    if (!Number.isSafeInteger(input.contextWindow) || input.contextWindow < 1) throw new Error('上下文长度必须是正整数');
    const contextWindowLimit = input.contextWindowLimit ?? previous?.contextWindowLimit ?? input.contextWindow;
    if (!Number.isSafeInteger(contextWindowLimit) || contextWindowLimit < input.contextWindow) {
        throw new Error('上下文长度不能超过模型上限');
    }
    if (!Number.isSafeInteger(input.maxTokens) || input.maxTokens < 1 || input.maxTokens > input.contextWindow) {
        throw new Error('最大输出 token 必须是正整数，且不超过上下文长度');
    }
    if (baseurl) {
        try {
            const url = new URL(baseurl);
            if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
        } catch {
            throw new Error('API 地址必须是有效的 HTTP 或 HTTPS URL');
        }
    }
    const apiKey = input.apiKey === undefined ? (previous?.apiKey ?? '') : input.apiKey === null ? '' : input.apiKey.trim();
    if (apiKey.length > 4096) throw new Error('API Key 不能超过 4096 个字符');
    if (baseurl && (!apiKey || apiKey.startsWith('!'))) throw new Error('自定义 API 地址需要有效的 API Key');
    return {
        modelId,
        name,
        protocol: input.protocol,
        baseurl,
        model,
        contextWindow: input.contextWindow,
        contextWindowLimit,
        maxTokens: input.maxTokens,
        thinkingLevel: input.thinkingLevel,
        ...(thinkingLevels ? { thinkingLevels } : {}),
        ...(inputModalities ? { input: inputModalities } : {}),
        ...(reasoning !== undefined ? { reasoning } : {}),
        cwd,
        apiKey,
    };
}

function views(): { profiles: ModelProfileView[]; choices: ModelChoice[] } {
    const profiles = listModelProfiles();
    const defaultModelId = getDefaultModelId();
    return {
        profiles: profiles.map(({ apiKey, ...profile }) => ({
            ...profile,
            apiKeyConfigured: !!apiKey,
            isDefault: profile.modelId === defaultModelId,
        })),
        choices: profiles.map(({ modelId, name, thinkingLevel, contextWindow, thinkingLevels, input, reasoning }) => ({
            modelId,
            name,
            thinkingLevel,
            contextWindow,
            ...(thinkingLevels ? { thinkingLevels } : {}),
            ...(input ? { input } : {}),
            ...(reasoning !== undefined ? { reasoning } : {}),
        })),
    };
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function finitePositiveInteger(record: Record<string, unknown>, keys: string[]): number | undefined {
    for (const key of keys) {
        const value = record[key];
        if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value;
    }
    return undefined;
}

function normalizeThinkingLevels(value: unknown): ModelProfile['thinkingLevels'] {
    if (!Array.isArray(value)) return undefined;
    const aliases: Record<string, ModelProfile['thinkingLevel']> = {
        none: 'none',
        off: 'none',
        low: 'low',
        medium: 'medium',
        high: 'high',
        xhigh: 'xHigh',
        'extra-high': 'xHigh',
        max: 'max',
        ultra: 'ultra',
    };
    const levels = value.flatMap((item) => {
        if (typeof item !== 'string') return [];
        const level = aliases[item.trim().toLowerCase()];
        return level ? [level] : [];
    });
    return levels.length ? Array.from(new Set(levels)) : undefined;
}

function normalizeProfileInput(value: unknown): ModelInputModality[] | undefined {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) throw new Error('无效的输入模态');
    const modalities = new Set<ModelInputModality>();
    for (const item of value) {
        if (!isModelInputModality(item)) throw new Error('无效的输入模态');
        modalities.add(item);
    }
    if (modalities.size === 0) return undefined;
    return modalities.has('image') ? ['text', 'image'] : ['text'];
}

function booleanField(record: Record<string, unknown>, keys: string[]): boolean | undefined {
    for (const key of keys) {
        const value = record[key];
        if (typeof value === 'boolean') return value;
    }
    return undefined;
}

function discoveredModalities(value: unknown): ModelInputModality[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const modalities = new Set<ModelInputModality>();
    for (const entry of value) {
        if (typeof entry !== 'string') continue;
        const normalized = entry.trim().toLowerCase();
        if (normalized === 'text') modalities.add('text');
        else if (normalized === 'image' || normalized === 'vision' || normalized === 'image_url' || normalized === 'input_image') {
            modalities.add('image');
        }
    }
    if (!modalities.size) return undefined;
    return modalities.has('image') ? ['text', 'image'] : ['text'];
}

function discoveredInput(item: Record<string, unknown>, metadata: Record<string, unknown>): ModelInputModality[] | undefined {
    const architecture = objectValue(item.architecture);
    const declared = discoveredModalities(
        item.input ??
            item.input_modalities ??
            item.inputModalities ??
            item.modalities ??
            metadata.modalities ??
            architecture?.input_modalities ??
            architecture?.modalities,
    );
    if (declared) return declared;
    const supportsImage =
        booleanField(item, ['supports_image_input', 'image_input', 'vision']) ??
        booleanField(metadata, ['supports_image_input', 'image_input', 'vision']);
    if (supportsImage === undefined) return undefined;
    return supportsImage ? ['text', 'image'] : ['text'];
}

function discoveredReasoning(item: Record<string, unknown>, metadata: Record<string, unknown>): boolean | undefined {
    const direct =
        booleanField(item, ['reasoning', 'supports_reasoning', 'reasoning_supported']) ??
        booleanField(metadata, ['reasoning', 'supports_reasoning', 'reasoning_supported']);
    if (direct !== undefined) return direct;
    if (objectValue(item.reasoning) || objectValue(metadata.reasoning)) return true;
    const parameters = item.supported_parameters ?? metadata.supported_parameters;
    if (Array.isArray(parameters) && parameters.some((entry) => typeof entry === 'string' && /reasoning/i.test(entry))) return true;
    return undefined;
}

function discoveredModel(value: unknown): DiscoveredModel | undefined {
    const item = objectValue(value);
    if (!item) return undefined;
    const idValue = item.id ?? item.name;
    if (typeof idValue !== 'string' || !idValue.trim()) return undefined;
    const id = idValue.trim().replace(/^models\//, '');
    const metadata = { ...objectValue(item.top_provider), ...objectValue(item.capabilities) };
    const contextWindow =
        finitePositiveInteger(item, ['context_length', 'context_window', 'contextWindow', 'inputTokenLimit', 'input_token_limit']) ??
        finitePositiveInteger(metadata, ['context_length', 'context_window', 'contextWindow', 'inputTokenLimit', 'input_token_limit']);
    const maxTokens =
        finitePositiveInteger(item, [
            'max_completion_tokens',
            'max_output_tokens',
            'maxTokens',
            'outputTokenLimit',
            'output_token_limit',
        ]) ??
        finitePositiveInteger(metadata, [
            'max_completion_tokens',
            'max_output_tokens',
            'maxTokens',
            'outputTokenLimit',
            'output_token_limit',
        ]);
    const levels = normalizeThinkingLevels(
        item.thinking_levels ?? item.thinkingLevels ?? item.reasoning_levels ?? item.reasoningLevels ?? item.reasoning_effort_levels,
    );
    const input = discoveredInput(item, metadata);
    const reasoning = discoveredReasoning(item, metadata);
    const name = item.display_name ?? item.displayName ?? item.name;
    return {
        id,
        name: typeof name === 'string' && name.trim() ? name.trim() : id,
        ...(contextWindow ? { contextWindow } : {}),
        ...(maxTokens ? { maxTokens } : {}),
        ...(levels ? { thinkingLevels: levels } : {}),
        ...(input ? { input } : {}),
        ...(reasoning !== undefined ? { reasoning } : {}),
    };
}

function modelListUrl(protocol: ModelProfile['protocol'], baseurl: string): URL {
    const url = new URL(baseurl);
    const path = url.pathname.replace(/\/+$/, '');
    if (protocol === 'azure-openai-responses') {
        const openAiPath = path.indexOf('/openai/');
        const prefix = openAiPath >= 0 ? path.slice(0, openAiPath) : path;
        url.pathname = `${prefix}/openai/deployments`;
        url.searchParams.set('api-version', '2023-05-15');
        return url;
    }
    if (!path.endsWith('/models')) url.pathname = `${path}/models`;
    return url;
}

function modelArray(payload: unknown): unknown[] {
    if (Array.isArray(payload)) return payload;
    const root = objectValue(payload);
    const values = root?.data ?? root?.models;
    return Array.isArray(values) ? values : [];
}

async function discoverModels(input: ModelDiscoveryInput): Promise<DiscoveredModel[]> {
    const existing = input.modelId ? getModelProfile(input.modelId) : undefined;
    if (input.modelId && !existing) throw new Error('MODEL_NOT_FOUND');
    const protocol = input.protocol;
    if (!TURN_PROTOCOLS.includes(protocol)) throw new Error('不支持的 API 协议');
    const baseurl = input.baseurl?.trim().replace(/\/+$/, '') ?? '';
    let url: URL;
    try {
        url = new URL(baseurl);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
    } catch {
        throw new Error('API 地址必须是有效的 HTTP 或 HTTPS URL');
    }
    const apiKey = input.apiKey === undefined ? (existing?.apiKey ?? '') : (input.apiKey ?? '').trim();
    if (!apiKey || apiKey.length > 4096) throw new Error('请填写有效的 API Key');
    url = modelListUrl(protocol, url.toString().replace(/\/$/, ''));

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (protocol === 'anthropic-messages') {
        headers['x-api-key'] = apiKey;
        headers['anthropic-version'] = '2023-06-01';
        url.searchParams.set('limit', '1000');
    } else if (protocol === 'google-generative-ai') {
        url.searchParams.set('key', apiKey);
    } else if (protocol === 'azure-openai-responses') {
        headers['api-key'] = apiKey;
    } else {
        headers.Authorization = `Bearer ${apiKey}`;
    }

    const response = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`MODEL_DISCOVERY_HTTP_${response.status}`);
    const models = modelArray(await response.json());
    const unique = new Map<string, DiscoveredModel>();
    for (const item of models) {
        const parsed = discoveredModel(item);
        if (parsed && !unique.has(parsed.id)) unique.set(parsed.id, parsed);
    }
    return Array.from(unique.values()).sort((left, right) => left.name.localeCompare(right.name));
}

function catalog(): ModelCatalog {
    ensureModelStorage();
    const { profiles, choices } = views();
    return { profiles, choices, defaultModelId: getDefaultModelId(), defaultCwd: homedir(), selection: getModelSelection() };
}

function chooser(): ModelChooser {
    ensureModelStorage();
    const { choices } = views();
    const selection = getModelSelection();
    if (!selection) return { choices, selection };
    const choice = choices.find(({ modelId }) => modelId === selection.modelId);
    if (choice?.thinkingLevels?.length && !choice.thinkingLevels.includes(selection.thinkingLevel)) {
        const normalized = {
            ...selection,
            thinkingLevel: choice.thinkingLevels.includes(choice.thinkingLevel) ? choice.thinkingLevel : choice.thinkingLevels[0],
        };
        setModelSelection(normalized);
        return { choices, selection: normalized };
    }
    return { choices, selection };
}

export default {
    catalog,

    chooser,

    discover: discoverModels,

    save(input: ModelProfileInput): ModelCatalog {
        ensureModelStorage();
        const previous = getModelProfile(input.modelId);
        const selection = getModelSelection();
        const defaultBeforeSave = getDefaultModelId();
        const profile = normalizedProfile(input, previous);
        saveModelProfile(profile);
        if (!defaultBeforeSave) setDefaultModelId(profile.modelId);
        if (!selection || !listModelProfiles().some(({ modelId }) => modelId === selection.modelId)) {
            setModelSelection({ modelId: profile.modelId, thinkingLevel: profile.thinkingLevel });
        } else if (selection.modelId === profile.modelId && selection.thinkingLevel === previous?.thinkingLevel) {
            setModelSelection({ modelId: profile.modelId, thinkingLevel: profile.thinkingLevel });
        }
        return catalog();
    },

    remove(modelId: string): ModelCatalog {
        ensureModelStorage();
        const profiles = listModelProfiles();
        if (!profiles.some((profile) => profile.modelId === modelId)) throw new Error('MODEL_NOT_FOUND');
        if (profiles.length === 1) throw new Error('至少保留一个模型配置');
        const defaultModelId = getDefaultModelId();
        const selection = getModelSelection();
        removeModelProfile(modelId);
        const remaining = listModelProfiles();
        const fallback = remaining[0];
        if (defaultModelId === modelId) setDefaultModelId(fallback.modelId);
        if (selection?.modelId === modelId) setModelSelection({ modelId: fallback.modelId, thinkingLevel: fallback.thinkingLevel });
        return catalog();
    },

    setDefault(modelId: string): ModelCatalog {
        ensureModelStorage();
        const profile = getModelProfile(modelId);
        if (!profile) throw new Error('MODEL_NOT_FOUND');
        setDefaultModelId(modelId);
        setModelSelection({ modelId, thinkingLevel: profile.thinkingLevel });
        return catalog();
    },

    select(selection: ModelSelection): ModelChooser {
        ensureModelStorage();
        if (!selection || !getModelProfile(selection.modelId)) throw new Error('MODEL_NOT_FOUND');
        if (!isThinkingLevel(selection.thinkingLevel)) throw new Error('INVALID_THINKING_LEVEL');
        setModelSelection(selection);
        return chooser();
    },
};
