import path from 'node:path';
import process from 'node:process';

import { AppDatabase, type DatabaseInfo, type JsonValue, type RunResult, type SettingEntry } from './database.ts';

export interface DatabasePoolOptions {
    /** 首次使用时预建的连接数，默认 7。 */
    min?: number;
    /** 连接池上限，默认 10。 */
    max?: number;
}

export interface DatabasePoolStats {
    size: number;
    idle: number;
    borrowed: number;
    min: number;
    max: number;
}

const DEFAULT_MIN_CONNECTIONS = 7;
const DEFAULT_MAX_CONNECTIONS = 10;

/**
 * 每个进程/worker 线程自己的同步 SQLite 连接池。
 *
 * `node:sqlite` 是同步 API，池不会让同一线程里的查询并行；它的作用是隔离
 * 事务/临时语句的连接归属，并给 worker 内部留下可控的连接上限。
 */
export class DatabasePool {
    readonly min: number;
    readonly max: number;
    private readonly idle: AppDatabase[] = [];
    private readonly borrowed = new Set<AppDatabase>();
    private readonly connections = new Set<AppDatabase>();
    private readonly createConnection: () => AppDatabase;
    private closed = false;

    constructor(createConnection: () => AppDatabase, options: DatabasePoolOptions = {}) {
        this.createConnection = createConnection;
        this.min = options.min ?? DEFAULT_MIN_CONNECTIONS;
        this.max = options.max ?? DEFAULT_MAX_CONNECTIONS;
        if (!Number.isInteger(this.min) || this.min < 1) {
            throw new Error(`[database] 连接池 min 必须是正整数，当前为 ${this.min}`);
        }
        if (!Number.isInteger(this.max) || this.max < this.min) {
            throw new Error(`[database] 连接池 max 必须不小于 min，当前 min=${this.min}, max=${this.max}`);
        }
    }

    /** 借用一条连接执行同步工作，结束后自动归还。 */
    withConnection<T>(work: (connection: AppDatabase) => T): T {
        const connection = this.acquire();
        try {
            return work(connection);
        } finally {
            this.release(connection);
        }
    }

    /**
     * 事务必须使用回调参数里的 connection。
     *
     * 不要写成 `db.transaction(() => db.run(...))`：内层 `db.run` 会借用另一条连接，
     * 不在当前事务里。
     */
    transaction<T>(work: (connection: AppDatabase) => T): T {
        return this.withConnection((connection) => connection.transaction(() => work(connection)));
    }

    get<T extends Record<string, unknown> = Record<string, unknown>>(
        sql: string,
        ...params: Parameters<AppDatabase['get']>[1][]
    ): T | undefined {
        return this.withConnection((connection) => connection.get<T>(sql, ...params));
    }

    all<T extends Record<string, unknown> = Record<string, unknown>>(sql: string, ...params: Parameters<AppDatabase['all']>[1][]): T[] {
        return this.withConnection((connection) => connection.all<T>(sql, ...params));
    }

    run(sql: string, ...params: Parameters<AppDatabase['run']>[1][]): RunResult {
        return this.withConnection((connection) => connection.run(sql, ...params));
    }

    exec(sql: string): void {
        this.withConnection((connection) => connection.exec(sql));
    }

    migrate(service: string, migrations: readonly string[]): void {
        this.withConnection((connection) => connection.migrate(service, migrations));
    }

    info(): DatabaseInfo {
        return this.withConnection((connection) => connection.info());
    }

    getSetting(key: string): JsonValue | null {
        return this.withConnection((connection) => connection.getSetting(key));
    }

    setSetting(key: string, value: JsonValue): SettingEntry {
        return this.withConnection((connection) => connection.setSetting(key, value));
    }

    deleteSetting(key: string): boolean {
        return this.withConnection((connection) => connection.deleteSetting(key));
    }

    listSettings(): SettingEntry[] {
        return this.withConnection((connection) => connection.listSettings());
    }

    stats(): DatabasePoolStats {
        return {
            size: this.connections.size,
            idle: this.idle.length,
            borrowed: this.borrowed.size,
            min: this.min,
            max: this.max,
        };
    }

    close(): void {
        if (this.closed) return;
        this.closed = true;
        for (const connection of this.connections) {
            try {
                connection.close();
            } catch {
                // 退出路径尽量关闭全部连接，不让单条连接影响其余清理
            }
        }
        this.connections.clear();
        this.idle.length = 0;
        this.borrowed.clear();
    }

    private acquire(): AppDatabase {
        if (this.closed) throw new Error('[database] 连接池已关闭');
        this.ensureMinimum();

        const connection = this.idle.pop();
        if (connection) {
            this.borrowed.add(connection);
            return connection;
        }

        if (this.connections.size >= this.max) {
            throw new Error(`[database] 连接池已耗尽（max=${this.max}）`);
        }

        const created = this.createConnection();
        this.connections.add(created);
        this.borrowed.add(created);
        return created;
    }

    private release(connection: AppDatabase): void {
        if (!this.borrowed.delete(connection)) return;
        if (this.closed) {
            this.connections.delete(connection);
            connection.close();
            return;
        }
        this.idle.push(connection);
    }

    private ensureMinimum(): void {
        while (this.connections.size < this.min) {
            const connection = this.createConnection();
            this.connections.add(connection);
            this.idle.push(connection);
        }
    }
}

function createConnection(): AppDatabase {
    const filename = process.env.WALI_DATABASE_PATH;
    if (!filename) throw new Error('[database] WALI_DATABASE_PATH 未配置');
    return new AppDatabase(path.resolve(filename));
}

/**
 * 当前进程/线程的静态数据库连接池。
 *
 * main service 和 utility worker 都通过这个入口拿连接；路径由 main 进程在启动时
 * 写入 `WALI_DATABASE_PATH`，utility 进程及其 worker 线程会继承环境变量。
 *
 * 默认 7 条、最多 10 条。每个进程/worker 线程各有一个池，不要跨线程共享连接对象。
 */
export const db = new DatabasePool(createConnection, { min: 7, max: 10 });

/** 只由 main 进程退出时调用；worker 随进程退出自然释放。 */
export function closeDatabase(): void {
    db.close();
}
