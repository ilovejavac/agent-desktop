import type { ChatAttachmentInput } from '~/service/chat/chatRuntime.events.ts';

export type ChatSkillReference = { name: string; path: string };
export type ChatDraft = readonly (string | ChatSkillReference)[];

/** 一次提交的完整输入：正文草稿 + 已解析出本地绝对路径的附件。 */
export type ChatPrompt = {
    draft: ChatDraft;
    attachments: ChatAttachmentInput[];
};

export function chatDraftText(draft: string | ChatDraft): string {
    return typeof draft === 'string' ? draft : draft.map((part) => (typeof part === 'string' ? part : part.name)).join('');
}

export function parseChatSkillReferences(text: string): ChatDraft {
    const parts: (string | ChatSkillReference)[] = [];
    let cursor = 0;
    for (const match of text.matchAll(/\[\$([^\]\r\n]+)\]\(([^)\r\n]+)\)/g)) {
        const [reference, name, path] = match;
        if (!/^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(path) || !/[\\/]SKILL\.md$/.test(path)) continue;
        if (match.index > cursor) parts.push(text.slice(cursor, match.index));
        parts.push({ name, path });
        cursor = match.index + reference.length;
    }
    if (cursor < text.length) parts.push(text.slice(cursor));
    return parts;
}
