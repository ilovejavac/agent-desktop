import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { Low, LowSync } from 'lowdb';
import { JSONFile, JSONFileSync } from 'lowdb/node';

/**
 * 一个 service 的简单 JSON 文件存储。
 *
 * 适合配置、少量 UI 状态、缓存索引这类“读整份、改一小块、写回整份”的数据。
 * 关系查询、事务或多写者共享请用 SQLite。
 *
 * 构造参数 defaults 只在文件不存在/为空时作为整份初始数据；已有文件不会被
 * 字段级合并，也不会用 defaults 补齐缺失字段。
 */
export class JsonStore<T> {
    readonly path: string;
    private readonly db: Low<T>;
    private ready?: Promise<void>;

    constructor(filename: string, defaults: T) {
        this.path = path.resolve(filename);
        mkdirSync(path.dirname(this.path), { recursive: true });
        this.db = new Low<T>(new JSONFile<T>(this.path), defaults);
    }

    /** 返回当前内存数据；修改后需要 write() 或使用 update()。 */
    async read(): Promise<T> {
        await this.ensureReady();
        return this.db.data;
    }

    /** 用一份完整数据覆盖文件。 */
    async write(data: T): Promise<void> {
        await this.ensureReady();
        this.db.data = data;
        await this.db.write();
    }

    /** 原地修改并原子写回；回调返回值不会被采用。 */
    async update(updater: (data: T) => void): Promise<T> {
        await this.ensureReady();
        await this.db.update(updater);
        return this.db.data;
    }

    /** 从磁盘重新读取，适合外部修改文件后的手动刷新。 */
    async reload(): Promise<T> {
        this.ready = this.db.read();
        await this.ready;
        return this.db.data;
    }

    private ensureReady(): Promise<void> {
        this.ready ??= this.db.read();
        return this.ready;
    }
}

/**
 * 同步版 LowDB store。
 *
 * 适合启动时读取的小配置；文件 I/O 会阻塞当前线程，大文件或热路径用异步版。
 */
export class JsonStoreSync<T> {
    readonly path: string;
    private readonly db: LowSync<T>;

    constructor(filename: string, defaults: T) {
        this.path = path.resolve(filename);
        mkdirSync(path.dirname(this.path), { recursive: true });
        this.db = new LowSync<T>(new JSONFileSync<T>(this.path), defaults);
        this.db.read();
    }

    /** 当前内存数据；修改后需要 write() 或使用 update()。 */
    get data(): T {
        return this.db.data;
    }

    read(): T {
        return this.db.data;
    }

    write(data: T): void {
        this.db.data = data;
        this.db.write();
    }

    /** 原地修改并写回；回调返回值不会被采用。 */
    update(updater: (data: T) => void): T {
        this.db.update(updater);
        return this.db.data;
    }

    reload(): T {
        this.db.read();
        return this.db.data;
    }
}
