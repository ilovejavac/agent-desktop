import type { ChatDraft } from './draft.ts';

/** 超过该字节数的正文不再内联塞进请求，改写入本地文件。粘贴与提交共用同一阈值。 */
export const INLINE_LIMIT_BYTES = 8 * 1024;

export async function prepareChatPrompt(draft: string | ChatDraft, writeTextFile?: (text: string) => Promise<string>): Promise<string> {
    const text = typeof draft === 'string'
        ? draft
        : draft.map((part) => (typeof part === 'string' ? part : `[$${part.name}](${part.path})`)).join('');
    if (!writeTextFile) return text;
    if (typeof draft !== 'string' && draft.some((part) => typeof part !== 'string')) return text;
    return new TextEncoder().encode(text).byteLength > INLINE_LIMIT_BYTES ? writeTextFile(text) : text;
}

export function inputAttachmentFilename(text: string): string | undefined {
    if (!/^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(text) || /[\r\n]/.test(text)) return undefined;
    return /[\\/]chat-attachments[\\/](pasted-text-[\da-f-]{36}\.txt)$/i.exec(text)?.[1];
}
