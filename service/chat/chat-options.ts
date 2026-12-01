import type { AgentOptions, UserInput } from '@centlu/agent-core';

export const chatOptions: AgentOptions = {
    cwd: "/Users/lucheng/project/dev/common-lib",
    setting: {
        revision: 1,
        model: 'deepseek-flash',
        apiKey: 'sk-c9240bd82fea4710afb0a0c763a787f3',
        baseurl: 'https://api.deepseek.com',
        maxTokens: 17000,
        contextWindow: 25000,
        thinkingLevel: 'max',
        protocol: 'openai-responses',
    },
};

export function chatInput(prompt: string): UserInput {
    return { kind: 'user-input', mode: 'followup', prompt, skills: [], attachments: [], mentions: [] };
}
