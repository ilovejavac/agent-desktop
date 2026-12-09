import type { TurnInputModality, TurnProtocol } from '@centlu/agent-core';

export const THINKING_LEVELS = ['none', 'low', 'medium', 'high', 'xHigh', 'max', 'ultra'] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

export const INPUT_MODALITIES = ['text', 'image'] as const satisfies readonly TurnInputModality[];
export type ModelInputModality = TurnInputModality;

export interface ModelProfile {
    modelId: string;
    name: string;
    protocol: TurnProtocol;
    baseurl: string;
    model: string;
    contextWindow: number;
    contextWindowLimit?: number;
    maxTokens: number;
    thinkingLevel: ThinkingLevel;
    thinkingLevels?: ThinkingLevel[];
    input?: ModelInputModality[];
    reasoning?: boolean;
    cwd: string;
    apiKey: string;
}

export type ModelProfileInput = Omit<ModelProfile, 'apiKey'> & { apiKey?: string | null };

export type ModelProfileView = Omit<ModelProfile, 'apiKey'> & {
    apiKeyConfigured: boolean;
    isDefault: boolean;
};

export interface ModelChoice {
    modelId: string;
    name: string;
    thinkingLevel: ThinkingLevel;
    contextWindow: number;
    thinkingLevels?: ThinkingLevel[];
    input?: ModelInputModality[];
    reasoning?: boolean;
}

export interface ModelSelection {
    modelId: string;
    thinkingLevel: ThinkingLevel;
}

export interface ModelCatalog {
    profiles: ModelProfileView[];
    choices: ModelChoice[];
    defaultModelId?: string;
    defaultCwd: string;
    selection?: ModelSelection;
}

export interface ModelChooser {
    choices: ModelChoice[];
    selection?: ModelSelection;
}

export interface ModelDiscoveryInput {
    modelId?: string;
    protocol: TurnProtocol;
    baseurl: string;
    apiKey?: string | null;
}

export interface DiscoveredModel {
    id: string;
    name: string;
    contextWindow?: number;
    maxTokens?: number;
    thinkingLevels?: ThinkingLevel[];
    input?: ModelInputModality[];
    reasoning?: boolean;
}

export const TURN_PROTOCOLS: readonly TurnProtocol[] = [
    'openai-responses',
    'openai-completions',
    'anthropic-messages',
    'google-generative-ai',
    'azure-openai-responses',
];

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
    return typeof value === 'string' && THINKING_LEVELS.includes(value as ThinkingLevel);
}

export function isModelInputModality(value: unknown): value is ModelInputModality {
    return typeof value === 'string' && INPUT_MODALITIES.includes(value as ModelInputModality);
}
