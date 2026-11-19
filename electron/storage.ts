import { constants } from 'node:fs';
import { access, appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

import { JsonStore, JsonStoreSync } from './json-store.ts';

const jsonStores = new Map<string, JsonStore<unknown>>();
const jsonStoresSync = new Map<string, JsonStoreSync<unknown>>();

/**
 * 文件存储的链式入口。
 *
 *   storage.file("~/.wali/session/2026/11/03/run.jsonl").write([...])
 *   storage.file("project.json").defaults({ projects: [] }).update(...)
 */
export const storage = {
    file(filename: string): StorageFile {
        return new StorageFile(resolveStoragePath(filename));
    },
};

export class StorageFile {
    private readonly filename: string;

    constructor(filename: string) {
        this.filename = filename;
    }

    /** 解析后的绝对路径。 */
    path(): string {
        return this.filename;
    }

    async exists(): Promise<boolean> {
        try {
            await access(this.filename, constants.F_OK);
            return true;
        } catch {
            return false;
        }
    }

    /**
     * 读取文件。
     *
     * `.jsonl` 按行解析成数组；`.json` 解析成对象；其它扩展名返回原始字符串。
     */
    async read<T = unknown>(): Promise<T | null> {
        const text = await readText(this.filename);
        if (text === null) return null;
        if (isJsonl(this.filename)) return parseJsonl(text) as T;
        if (isJson(this.filename)) return JSON.parse(text) as T;
        return text as T;
    }

    /**
     * 覆盖写入。
     *
     * `.jsonl` 的数组会写成每行一个 JSON；`.json` 写格式化 JSON；字符串原样写入。
     */
    async write(data: unknown): Promise<void> {
        await mkdir(path.dirname(this.filename), { recursive: true });
        await writeFile(this.filename, serialize(data, this.filename), 'utf8');
    }

    /** 追加写入；`.jsonl` 的数组会逐行追加。 */
    async append(data: unknown): Promise<void> {
        const text = serializeAppend(data, this.filename);
        if (!text) return;
        await mkdir(path.dirname(this.filename), { recursive: true });
        await appendFile(this.filename, text, 'utf8');
    }

    async delete(): Promise<boolean> {
        const existed = await this.exists();
        if (existed) await rm(this.filename, { force: true });
        return existed;
    }

    /**
     * 打开带默认值的 LowDB JSON store。
     *
     * 只支持 `.json` 文件；需要 JSONL 时直接用 write/append/read。
     */
    defaults<T>(defaults: T): JsonStore<T> {
        if (!isJson(this.filename)) {
            throw new Error('[storage] defaults() 只支持 .json 文件');
        }
        const existing = jsonStores.get(this.filename);
        if (existing) return existing as JsonStore<T>;
        const store = new JsonStore<T>(this.filename, defaults);
        jsonStores.set(this.filename, store as JsonStore<unknown>);
        return store;
    }

    /** 同步版 LowDB；只支持 `.json`，会阻塞当前线程。 */
    defaultsSync<T>(defaults: T): JsonStoreSync<T> {
        if (!isJson(this.filename)) {
            throw new Error('[storage] defaultsSync() 只支持 .json 文件');
        }
        const existing = jsonStoresSync.get(this.filename);
        if (existing) return existing as JsonStoreSync<T>;
        const store = new JsonStoreSync<T>(this.filename, defaults);
        jsonStoresSync.set(this.filename, store as JsonStoreSync<unknown>);
        return store;
    }
}

function resolveStoragePath(filename: string): string {
    if (typeof filename !== 'string' || filename.trim().length === 0) {
        throw new Error('[storage] filename 不能为空');
    }
    if (filename === '~') return os.homedir();
    if (/^~[\\/]/.test(filename)) return path.resolve(os.homedir(), filename.slice(2));
    if (path.isAbsolute(filename)) return path.resolve(filename);

    const directory = process.env.WALI_JSON_DATA_DIR;
    if (!directory) throw new Error('[storage] WALI_JSON_DATA_DIR 未配置');
    return path.resolve(directory, filename);
}

function extensionOf(filename: string): string {
    return path.extname(filename).toLowerCase();
}

function isJson(filename: string): boolean {
    return extensionOf(filename) === '.json';
}

function isJsonl(filename: string): boolean {
    return extensionOf(filename) === '.jsonl';
}

async function readText(filename: string): Promise<string | null> {
    try {
        return await readFile(filename, 'utf8');
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
    }
}

function parseJsonl(text: string): unknown[] {
    const values: unknown[] = [];
    for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        values.push(JSON.parse(line));
    }
    return values;
}

function serialize(data: unknown, filename: string): string {
    if (typeof data === 'string') return data;
    if (data instanceof Uint8Array) return Buffer.from(data).toString('utf8');
    if (isJsonl(filename)) return serializeJsonl(data);

    const text = JSON.stringify(data, null, isJson(filename) ? 2 : undefined);
    if (text === undefined) throw new Error('[storage] 数据无法 JSON 序列化');
    return `${text}\n`;
}

function serializeAppend(data: unknown, filename: string): string {
    if (typeof data === 'string') {
        return isJsonl(filename) && !data.endsWith('\n') ? `${data}\n` : data;
    }
    if (data instanceof Uint8Array) return Buffer.from(data).toString('utf8');
    if (isJsonl(filename)) return serializeJsonl(data);

    const text = JSON.stringify(data);
    if (text === undefined) throw new Error('[storage] 数据无法 JSON 序列化');
    return `${text}\n`;
}

function serializeJsonl(data: unknown): string {
    const values = Array.isArray(data) ? data : [data];
    if (values.length === 0) return '';
    return `${values
        .map((value) => {
            const line = JSON.stringify(value);
            if (line === undefined) throw new Error('[storage] 数据无法 JSON 序列化');
            return line;
        })
        .join('\n')}\n`;
}
