import { chatManager } from '../chat/chat-manager.ts';
import { canCompactChat, compactChat } from '../chat/chatRuntime.worker.ts';
import type { ModelSelection } from '../model/model.model.ts';

type CommandContext = { sessionId?: string; selection?: ModelSelection };

const labels = {
    en: { system: 'System', skills: 'Skills', compact: 'Compact the current conversation context' },
    zh: { system: '系统', skills: '技能', compact: '压缩当前对话的上下文' },
};

const compact = {
    id: 'compact',
    name: '/compact',
    icon: 'compact',
    isEnabled: canCompactChat,
    execute: compactChat,
} as const;

const skillId = (name: string, path: string) => JSON.stringify([name, path]);

export default {
    async list(sessionId?: string, locale?: string) {
        const label = locale?.toLowerCase().startsWith('zh') ? labels.zh : labels.en;
        const skills = await chatManager.getSkills();
        return [
            {
                id: 'system',
                label: label.system,
                commands: [
                    {
                        id: compact.id,
                        name: compact.name,
                        description: label.compact,
                        icon: compact.icon,
                        disabled: !compact.isEnabled(sessionId),
                        executeId: compact.id,
                    },
                ],
            },
            {
                id: 'skills',
                label: label.skills,
                commands: skills.map(({ name, description, path }) => ({
                    id: skillId(name, path),
                    name,
                    description,
                    icon: 'skill' as const,
                    disabled: false,
                    insert: { name, path },
                })),
            },
        ] as const;
    },

    async execute(id: string, { sessionId, selection }: CommandContext): Promise<void> {
        if (id !== compact.id) throw new Error('COMMAND_NOT_FOUND');
        await compact.execute(sessionId, selection);
    },
};
