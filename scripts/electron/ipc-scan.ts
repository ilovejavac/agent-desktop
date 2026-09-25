import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import ts from "typescript";

import { MODULE_NAME_PATTERN } from "../../electron/ipc/channel.ts";
import { SERVICE_GENERATED, ROOT, SERVICE_DIR } from "./paths.ts";

/** File suffix selects execution; Events inherit the owning module's transport. */
const MAIN_SUFFIX = '.main.ts';
const WORKER_SUFFIX = '.worker.ts';
const EVENTS_SUFFIX = ".events.ts";

/** 稳定的字典序比较（ASCII，与 locale 无关，保证生成物可复现） */
const byPath = (a: string, b: string): number => Number(a > b) - Number(a < b);

export interface ScannedFile {
    /** 文件名去掉后缀 */
    moduleName: string;
    mode?: "thread" | "main";
    /** 绝对路径 */
    file: string;
    /** Import path via the root alias. */
    specifier: string;
}

export interface IpcScanResult {
    /** service/*.main.ts and *.worker.ts —— 命令 */
    modules: ScannedFile[];
    /** service/*.events.ts —— 事件契约 */
    events: ScannedFile[];
}

function collectFiles(dir: string, out: string[]): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) collectFiles(full, out);
        else out.push(full);
    }
}

function scanKind(files: string[], suffix: string, kindLabel: string): ScannedFile[] {
    const found: ScannedFile[] = [];
    const byName = new Map<string, string>();

    for (const file of files) {
        if (!file.endsWith(suffix)) continue;

        const relative = path.relative(ROOT, file);
        const moduleName = path.basename(file).slice(0, -suffix.length);

        if (!MODULE_NAME_PATTERN.test(moduleName)) {
            throw new Error(
                `[ipc:scan] 分组名不合法: "${moduleName}"（${relative}）\n    规则：小写字母开头，只能含小写字母/数字/连字符`,
            );
        }

        const previous = byName.get(moduleName);
        if (previous) {
            throw new Error(
                `[ipc:scan] 同名${kindLabel}文件冲突: "${moduleName}"\n    ${path.relative(ROOT, previous)}\n    ${relative}\n    分组名由文件名决定，同类文件重名会撞通道 —— 改掉其中一个文件名。`,
            );
        }

        byName.set(moduleName, file);
        // 生成物里统一用 `~/` 别名（= 项目根目录），不用 `./` / `../`，
        // 这样生成物被挪位置也不会失效。别名在 tsconfig / vite / esbuild 三处都配了。
        const relativeToRoot = path.relative(ROOT, file).split(path.sep).join("/");
        const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
        if (suffix === EVENTS_SUFFIX) {
            const exported = source.statements.some(node =>
                ((ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) &&
                    node.name.text === 'Events' && node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) ||
                (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause) &&
                    node.exportClause.elements.some(element => element.name.text === 'Events')));
            if (!exported) throw new Error(`[ipc:scan] ${relative}: export type Events (or export interface Events) is required`);
            found.push({ moduleName, file, specifier: `~/${relativeToRoot}` });
            continue;
        }
        if (source.statements.some(node => ts.isImportDeclaration(node) && node.importClause?.namedBindings &&
            ts.isNamedImports(node.importClause.namedBindings) && node.importClause.namedBindings.elements.some(binding =>
                (binding.propertyName ?? binding.name).text === 'main'))) {
            throw new Error(`[ipc:scan] ${relative}: main(...) was removed; use a .main.ts file with a plain default object`);
        }
        found.push({ moduleName, file, specifier: `~/${relativeToRoot}`, mode: suffix === MAIN_SUFFIX ? 'main' : 'thread' });
    }

    return found;
}

/**
 * 扫描 service/ 下的 *.main.ts / *.worker.ts 与 *.events.ts。
 *
 * 同类文件重名会直接抛错（不做静默覆盖）：分组名就是文件名，
 * 两个文件同名意味着通道名撞车，谁覆盖谁都是隐藏 bug。
 */
export function scanIpc(serviceDir = SERVICE_DIR): IpcScanResult {
    if (!fs.existsSync(serviceDir)) return { modules: [], events: [] };

    const files: string[] = [];
    collectFiles(serviceDir, files);
    files.sort(byPath);

    const obsolete = files.find(file => file.endsWith('.ipc.ts'));
    if (obsolete) throw new Error(`[ipc:scan] obsolete service file: ${path.relative(ROOT, obsolete)}; rename to .main.ts or .worker.ts`);
    const modules = [...scanKind(files, MAIN_SUFFIX, '命令'), ...scanKind(files, WORKER_SUFFIX, '命令')].sort((a, b) => byPath(a.file, b.file));
    const owners = new Set<string>();
    for (const module of modules) {
        if (owners.has(module.moduleName)) throw new Error(`[ipc:scan] duplicate module: ${module.moduleName} (.main.ts and .worker.ts cannot coexist)`);
        owners.add(module.moduleName);
    }
    const events = scanKind(files, EVENTS_SUFFIX, "事件");
    for (const event of events) {
        const owner = modules.find(module => module.moduleName === event.moduleName);
        if (!owner) throw new Error(`[ipc:scan] orphan event module: ${event.moduleName}`);
        event.mode = owner.mode;
    }
    return { modules, events };
}

/** One physical file. esbuild query views expose implementations only to their owning entry. */
export function renderServiceFile(scanned: IpcScanResult = scanIpc(), suffix = ''): string {
    if (!['', '?main', '?worker'].includes(suffix)) throw new Error(`Unknown service view: ${suffix}`);
    const native = scanned.modules.filter(m => m.mode === 'main');
    const workers = scanned.modules.filter(m => m.mode === 'thread');
    const direct = scanned.events.filter(e => e.mode === 'thread').map(e => e.moduleName);
    const imports = suffix === '?main' ? native.map((m, i) => `import m${i} from ${JSON.stringify(m.specifier)};`).join('\n') : '';
    const modules = suffix === '?main' ? `export const modules = {\n${native.map((m, i) => `    ${JSON.stringify(m.moduleName)}: m${i},`).join('\n')}\n};` :
        `export declare const modules: Pick<IpcModules, ${native.map(m => JSON.stringify(m.moduleName)).join(' | ') || 'never'}>;`;
    const loaders = suffix === '?worker' ? `export const loaders: Record<string, () => Promise<{ default: Handlers }>> = {\n${workers.map(m => `    ${JSON.stringify(m.moduleName)}: () => import(${JSON.stringify(m.specifier)}),`).join('\n')}\n};` :
        'export declare const loaders: Record<string, () => Promise<{ default: Handlers }>>;';
    return `// Generated by scripts/electron/ipc-scan.ts. Do not edit.
// Default import: types + routing only (safe in renderer/main/utility).
// ?main / ?worker: build-time implementation views; no extra files are written.
${imports}
type Handlers = Record<string, (...args: any[]) => unknown>;
type ServiceModules<T extends Record<string, Handlers>> = T;
// The file suffix selects transport, but cannot make task(...) legal in native main.
import type { Task } from '~/electron/thread/contract.ts';
type MainMethods<T> = { [K in keyof T]: T[K] extends Task ? never : T[K] };
type MainOnly<T extends MainMethods<T>> = T;
export type IpcModules = ServiceModules<{
${scanned.modules.map(m => `    ${JSON.stringify(m.moduleName)}: ${m.mode === 'main' ? `MainOnly<` : ''}typeof import(${JSON.stringify(m.specifier)}).default${m.mode === 'main' ? '>' : ''};`).join('\n')}
}>;
export type IpcEvents = {
${scanned.events.map(e => `    ${JSON.stringify(e.moduleName)}: import(${JSON.stringify(e.specifier)}).Events;`).join('\n')}
};
export type DirectEventGroups = ${direct.map(name => JSON.stringify(name)).join(' | ') || 'never'};
export type DirectEvents = Pick<IpcEvents, DirectEventGroups>;
export type MainEvents = Omit<IpcEvents, DirectEventGroups>;
export const threadGroups: readonly string[] = ${JSON.stringify(workers.map(m => m.moduleName))};
export const directGroups: readonly string[] = ${JSON.stringify(direct)};
${modules}
${loaders}
`;
}

export function writeServiceFile(): IpcScanResult {
    const scanned = scanIpc();
    fs.writeFileSync(SERVICE_GENERATED, renderServiceFile(scanned));
    // Retire only generator-owned legacy outputs, never user-written service files.
    for (const legacy of ['ipc.modules.gen.ts', 'ipc.routes.gen.ts', 'ipc.workers.gen.ts']) {
        fs.rmSync(path.join(ROOT, legacy), { force: true });
    }
    return scanned;
}

/**
 * 给 esbuild 的 onLoad 声明 watch 依赖：包含所有子目录，
 * 这样**新增**一个文件也能触发重建（dev 下接着重启 electron）。
 * esbuild 的 watchDirs 不递归，所以要自己把子目录列出来。
 */
export function ipcWatchDirs(): string[] {
    if (!fs.existsSync(SERVICE_DIR)) return [];

    const dirs = [SERVICE_DIR];
    const collect = (dir: string): void => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            const full = path.join(dir, entry.name);
            dirs.push(full);
            collect(full);
        }
    };
    collect(SERVICE_DIR);

    return dirs;
}

// 仅在 `bun scripts/electron/ipc-scan.ts` 直接执行时跑（被 import 时不跑）
const isMain = (import.meta as ImportMeta & { main?: boolean }).main === true;

if (isMain) {
    try {
        const scanned = writeServiceFile();
        const names = (list: ScannedFile[]): string => list.map((m) => m.moduleName).join(", ") || "（无）";
        console.log(`[ipc:scan] 已生成 ${path.relative(ROOT, SERVICE_GENERATED)}`);
        console.log(`  命令 ${scanned.modules.length} 个分组: ${names(scanned.modules)}`);
        console.log(`  事件 ${scanned.events.length} 个分组: ${names(scanned.events)}`);
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exit(1);
    }
}
