import type { ChatAttachmentInput } from '~/service/chat/chatRuntime.events.ts';

export type ResolvableAttachment = {
    id: string;
    name: string;
    file?: File;
};

/**
 * 把输入框附件解析成 Agent Worker 可读的本地绝对路径。
 * 有真实磁盘路径的文件直接使用；没有路径的（例如剪贴板截图）落盘后再返回。
 */
export async function resolveChatAttachment(
    item: ResolvableAttachment,
    dependencies: {
        getPathForFile?: (file: File) => string | undefined;
        save: (input: { name: string; mime: string; bytes: Uint8Array }) => Promise<string>;
    },
): Promise<ChatAttachmentInput> {
    const file = item.file;
    const mime = file?.type?.trim() || 'application/octet-stream';
    const name = item.name || `attachment-${item.id}`;
    let path = '';
    if (file && dependencies.getPathForFile) {
        try {
            path = dependencies.getPathForFile(file) ?? '';
        } catch {
            path = '';
        }
    }
    if (!path && file) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        path = await dependencies.save({ name, mime, bytes });
    }
    if (!path) throw new Error('ATTACHMENT_PATH_UNAVAILABLE');
    return { name, path, mime };
}
