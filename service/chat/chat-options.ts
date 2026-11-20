import type { AgentOptions } from '@wali/agent-core';

export const chatOptions = {
    model: 'group/gpt',
    apikey: 'magpie',
    baseurl: 'http://127.0.0.1:3425/v1',
    provider: 'openai',
    auth: 'api-key',
    maxTokens: 350000,
    contextWindow: 450000,
    thinking: 'high',
    reasoning: true,
    protocol: 'responses',
} satisfies AgentOptions;
