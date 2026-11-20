import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export default {
    async write(text: string): Promise<string> {
        if (typeof text !== 'string' || !text.length) throw new Error('INVALID_TEXT');
        const dataDirectory = process.env.WALI_JSON_DATA_DIR;
        if (!dataDirectory) throw new Error('[textFile] WALI_JSON_DATA_DIR 未配置');
        const directory = resolve(dataDirectory, 'chat-attachments');
        await mkdir(directory, { mode: 0o700, recursive: true });
        const filename = join(directory, `pasted-text-${randomUUID()}.txt`);
        await writeFile(filename, text, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
        return filename;
    },
};
