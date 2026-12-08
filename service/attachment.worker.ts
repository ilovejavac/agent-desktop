import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

export type AttachmentSaveInput = {
    name: string;
    mime: string;
    bytes: Uint8Array;
};

/** 只保留安全的短扩展名，其余一律不带扩展名；落到磁盘的文件名总是由 UUID 生成。 */
function safeExtension(name: string): string {
    const extension = extname(name).toLowerCase();
    return /^\.[a-z0-9]{1,10}$/.test(extension) ? extension : '';
}

export default {
    /**
     * 保存没有磁盘路径的附件内容（例如剪贴板截图），返回 Agent Worker 可读的绝对路径。
     * 目录与 `textFile.write` 一致：`userData/json/chat-attachments`。
     */
    async save(input: AttachmentSaveInput): Promise<string> {
        if (!input || typeof input.name !== 'string' || input.name.length === 0) throw new Error('INVALID_ATTACHMENT');
        if (!(input.bytes instanceof Uint8Array) || input.bytes.length === 0) throw new Error('INVALID_ATTACHMENT');
        const dataDirectory = process.env.WALI_JSON_DATA_DIR;
        if (!dataDirectory) throw new Error('[attachment] WALI_JSON_DATA_DIR 未配置');
        const directory = resolve(dataDirectory, 'chat-attachments');
        await mkdir(directory, { mode: 0o700, recursive: true });
        const filename = join(directory, `attachment-${randomUUID()}${safeExtension(input.name)}`);
        await writeFile(filename, input.bytes, { mode: 0o600, flag: 'wx' });
        return filename;
    },
};
