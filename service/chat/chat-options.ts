import type { AgentOptions, TurnCredentials, UserInput } from '@centlu/agent-core';
import type { ModelProfile, ThinkingLevel } from '../model/model.model.ts';
import type { ChatAttachmentInput, ChatRuntimeInputMode } from './chatRuntime.events.ts';

export function createChatOptions(profile: ModelProfile, thinkingLevel: ThinkingLevel = profile.thinkingLevel): AgentOptions {
    return {
        cwd: profile.cwd,
        setting: {
            revision: 1,
            baseurl: profile.baseurl || undefined,
            protocol: profile.protocol,
            model: profile.model,
            contextWindow: profile.contextWindow,
            maxTokens: profile.maxTokens,
            thinkingLevel,
            ...(profile.input ? { input: profile.input } : {}),
            ...(profile.reasoning !== undefined ? { reasoning: profile.reasoning } : {}),
        },
    };
}

export function createChatCredentials(profile: ModelProfile): TurnCredentials {
    return { apiKey: profile.apiKey };
}

export function chatInput(
    prompt: string,
    mode: ChatRuntimeInputMode = 'steer',
    attachments: ChatAttachmentInput[] = [],
): UserInput {
    return {
        kind: 'user-input',
        mode,
        prompt,
        attachments: attachments.map((attachment, index) => ({
            index,
            name: attachment.name,
            path: attachment.path,
            detail: attachment.detail ?? '',
            mime: attachment.mime || 'application/octet-stream',
        })),
        mentions: [],
    };
}
