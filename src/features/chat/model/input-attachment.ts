const inlineLimitBytes = 8 * 1024;

export async function prepareChatPrompt(text: string, writeTextFile: (text: string) => Promise<string>): Promise<string> {
    return new TextEncoder().encode(text).byteLength > inlineLimitBytes ? writeTextFile(text) : text;
}

export function inputAttachmentFilename(text: string): string | undefined {
    if (!/^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(text) || /[\r\n]/.test(text)) return undefined;
    return /[\\/]chat-attachments[\\/](pasted-text-[\da-f-]{36}\.txt)$/i.exec(text)?.[1];
}
