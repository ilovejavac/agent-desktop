import { mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export interface DatabaseInfo {
    /** 数据库文件的绝对路径；内存数据库为 `:memory:` */
    path: string;
    schemaVersion: number;
    sizeBytes: number;
}

export interface SettingEntry {
    key: string;
    value: JsonValue;
    updatedAt: number;
}

export interface RunResult {
    changes: number;
    lastInsertRowid: number | bigint;
}

interface SettingRow {
    key: string;
    value: string;
    updated_at: number;
}

interface VersionRow {
    version: number;
}

const MAX_SETTING_KEY_LENGTH = 200;

const MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS __wali_migrations (
    service TEXT NOT NULL,
    version INTEGER NOT NULL,
    applied_at INTEGER NOT NULL,
    PRIMARY KEY (service, version)
) STRICT;`;

/** core 只放框架级数据；业务表迁移属于各自 service。 */
const CORE_MIGRATIONS: readonly string[] = [
    `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
    ) STRICT;`,
];

function assertSettingKey(key: string): void {
    if (typeof key !== 'string' || key.length === 0 || key.length > MAX_SETTING_KEY_LENGTH) {
        throw new Error(`[database] 设置 key 必须是 1-${MAX_SETTING_KEY_LENGTH} 个字符的字符串`);
    }
}

function encodeSetting(value: JsonValue): string {
    let encoded: string | undefined;
    try {
        encoded = JSON.stringify(value);
    } catch (cause) {
        throw new Error('[database] 设置值必须是可 JSON 序列化的数据', { cause });
    }
    if (encoded === undefined) {
        throw new Error('[database] 设置值必须是可 JSON 序列化的数据');
    }
    return encoded;
}

/**
 * 每个进程/worker 线程各自的 SQLite 连接。
 *
 * `node:sqlite` 是同步 API；主进程只做短操作。业务表如果需要长查询，
 * 应放到 utility/worker 进程里并使用自己的连接，避免阻塞主进程事件循环。
 */
export class AppDatabase {
    readonly path: string;
    private readonly db: DatabaseSync;
    private closed = false;
    private transactionDepth = 0;

    constructor(filename: string) {
        this.path = filename === ':memory:' ? filename : path.resolve(filename);
        if (this.path !== ':memory:') {
            mkdirSync(path.dirname(this.path), { recursive: true });
        }

        this.db = new DatabaseSync(this.path, {
            enableForeignKeyConstraints: true,
            timeout: 5_000,
        });

        try {
            this.db.exec('PRAGMA journal_mode = WAL;');
            this.db.exec('PRAGMA synchronous = NORMAL;');
            this.db.exec('PRAGMA busy_timeout = 5000;');
            this.db.exec(MIGRATIONS_TABLE);
            this.migrate('core', CORE_MIGRATIONS);
        } catch (error) {
            this.db.close();
            throw error;
        }
    }

    info(): DatabaseInfo {
        this.assertOpen();
        return {
            path: this.path,
            schemaVersion: this.readSchemaVersion(),
            sizeBytes: this.sizeBytes(),
        };
    }

    /**
     * 执行 SQL 并返回第一行。业务 service 应优先用参数绑定，不要拼字符串。
     */
    get<T extends Record<string, unknown> = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T | undefined {
        this.assertOpen();
        return this.db.prepare(sql).get(...params) as T | undefined;
    }

    /** 执行查询并返回全部行。 */
    all<T extends Record<string, unknown> = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T[] {
        this.assertOpen();
        return this.db.prepare(sql).all(...params) as unknown as T[];
    }

    /** 执行 INSERT / UPDATE / DELETE。 */
    run(sql: string, ...params: SQLInputValue[]): RunResult {
        this.assertOpen();
        const result = this.db.prepare(sql).run(...params);
        return {
            changes: Number(result.changes),
            lastInsertRowid: result.lastInsertRowid,
        };
    }

    exec(sql: string): void {
        this.assertOpen();
        this.db.exec(sql);
    }

    /** 需要反复执行同一条语句时，由业务 service 自己缓存 prepared statement。 */
    prepare(sql: string): StatementSync {
        this.assertOpen();
        return this.db.prepare(sql);
    }

    /**
     * 在同一个连接上执行事务。嵌套调用复用外层事务，不额外 BEGIN。
     */
    transaction<T>(work: () => T): T {
        this.assertOpen();
        if (this.transactionDepth > 0) return work();

        this.db.exec('BEGIN IMMEDIATE;');
        this.transactionDepth++;
        try {
            const result = work();
            this.db.exec('COMMIT;');
            return result;
        } catch (error) {
            try {
                this.db.exec('ROLLBACK;');
            } catch {
                // 保留原始业务/迁移错误
            }
            throw error;
        } finally {
            this.transactionDepth--;
        }
    }

    /**
     * 按 service 独立执行迁移。
     *
     * 每个 service 使用自己的命名空间（通常等于文件名），版本记录在
     * `__wali_migrations`，多个 main/worker 连接同时启动也不会重复建表。
     */
    migrate(service: string, migrations: readonly string[]): void {
        this.assertOpen();
        assertMigrationNamespace(service);
        this.db.exec(MIGRATIONS_TABLE);

        for (let index = 0; index < migrations.length; index++) {
            this.transaction(() => {
                const version = this.readServiceVersion(service);
                if (version > index) return;
                if (version < index) {
                    throw new Error(`[database] ${service} 的迁移记录不连续：已到版本 ${version}，却准备执行第 ${index + 1} 条`);
                }
                this.db.exec(migrations[index]);
                this.db
                    .prepare('INSERT INTO __wali_migrations (service, version, applied_at) VALUES (?, ?, ?)')
                    .run(service, index + 1, Date.now());
            });
        }

        const version = this.readServiceVersion(service);
        if (version > migrations.length) {
            throw new Error(`[database] ${service} 的 schema 版本 ${version} 高于当前代码支持的 ${migrations.length}，请升级应用`);
        }
    }

    getSetting(key: string): JsonValue | null {
        this.assertOpen();
        assertSettingKey(key);
        const row = this.db.prepare('SELECT key, value, updated_at FROM settings WHERE key = ?').get(key) as SettingRow | undefined;
        if (!row) return null;
        return this.decodeSetting(row.key, row.value);
    }

    setSetting(key: string, value: JsonValue): SettingEntry {
        this.assertOpen();
        assertSettingKey(key);
        const encoded = encodeSetting(value);
        const updatedAt = Date.now();
        this.db
            .prepare(
                `INSERT INTO settings (key, value, updated_at)
                 VALUES (?, ?, ?)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
            )
            .run(key, encoded, updatedAt);
        return { key, value, updatedAt };
    }

    deleteSetting(key: string): boolean {
        this.assertOpen();
        assertSettingKey(key);
        const result = this.db.prepare('DELETE FROM settings WHERE key = ?').run(key);
        return Number(result.changes) > 0;
    }

    listSettings(): SettingEntry[] {
        this.assertOpen();
        const rows = this.db.prepare('SELECT key, value, updated_at FROM settings ORDER BY key').all() as unknown as SettingRow[];
        return rows.map((row) => ({
            key: row.key,
            value: this.decodeSetting(row.key, row.value),
            updatedAt: row.updated_at,
        }));
    }

    close(): void {
        if (this.closed) return;
        this.db.close();
        this.closed = true;
    }

    private readSchemaVersion(): number {
        const row = this.db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM __wali_migrations').get() as VersionRow | undefined;
        const version = Number(row?.version ?? 0);
        if (!Number.isInteger(version) || version < 0) {
            throw new Error(`[database] 无法读取数据库 schema 版本: ${String(row?.version)}`);
        }
        return version;
    }

    private readServiceVersion(service: string): number {
        const row = this.db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM __wali_migrations WHERE service = ?').get(service) as
            VersionRow | undefined;
        return Number(row?.version ?? 0);
    }

    private decodeSetting(key: string, encoded: string): JsonValue {
        try {
            return JSON.parse(encoded) as JsonValue;
        } catch (cause) {
            throw new Error(`[database] 设置 "${key}" 的 JSON 数据已损坏`, { cause });
        }
    }

    private sizeBytes(): number {
        if (this.path === ':memory:') return 0;
        try {
            return statSync(this.path).size;
        } catch {
            return 0;
        }
    }

    private assertOpen(): void {
        if (this.closed) throw new Error('[database] 数据库连接已关闭');
    }
}

function assertMigrationNamespace(service: string): void {
    if (!/^[a-z][a-z0-9-]*$/.test(service)) {
        throw new Error(`[database] 迁移命名空间不合法: "${service}"，应使用 service 文件名`);
    }
}
