import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import ts from "typescript";

import { MODULE_NAME_PATTERN } from "../../electron/ipc/channel.ts";
import { IPC_MODULES_GEN, ROOT, SERVICE_DIR } from "./paths.ts";

/**
 * IPC 自动扫描 —— 唯一的"约定"都在这个文件里。
 *
 * **两类**文件，都放 service/ 下（子目录会一起扫），文件名决定分组名：
 *
 *   ① service/<group>.ipc.ts        命令（渲染层 → 主进程）
 *        export default { 方法名: 实现 }
 *        通道 `${group}:${方法名}`
 *        主进程注册后，渲染层：await desktop.<group>.<方法名>(...)
 *
 *   ② service/<group>.events.ts     事件（主进程 → 渲染层），可选
 *        export type Events = { 事件名: payload 类型 }     （只有类型，没有运行时导出）
 *        消息 `${group}:${事件名}`
 *        主进程：emit.<group>.<事件名>(payload)
 *        渲染层：events.<group>.<事件名>((payload) => ...)
 *
 * 两类文件可以同名（同一个 group 既发命令又发事件），这不算冲突。
 *
 * 生成物在**项目根目录**的 ipc.modules.gen.ts：
 *   - 主进程 import 它拿运行时值（收集到的 export default 对象）
 *   - 渲染层 import type 它拿类型（命令签名 + 事件 payload）
 *   - 它是 gitignore 的，由这个文件生成；service/ 里不出现任何生成物
 *
 * 于是新增一个 IPC 只需要在 service/ 下建**一个**文件，electron/ 和 preload 都不用改。
 *
 * 注意：service/*.ts 的顶层代码在主进程启动时就会执行（被生成物的顶层 import）。
 * 重活别写在顶层，放进函数里或做惰性初始化。
 *
 * 这个文件跑在 Node 里（被 scripts/electron/{ipc-plugin,shared}.ts 引入，
 * 也会被 `bun scripts/electron/ipc-scan.ts` 直接执行），不会被打进主进程产物。
 */

const IPC_SUFFIX = ".ipc.ts";
const EVENTS_SUFFIX = ".events.ts";

/** 稳定的字典序比较（ASCII，与 locale 无关，保证生成物可复现） */
const byPath = (a: string, b: string): number => Number(a > b) - Number(a < b);

export interface ScannedFile {
    /** 文件名去掉后缀 */
    moduleName: string;
    mode?: "thread" | "direct";
    /** 绝对路径 */
    file: string;
    /** 相对生成物所在目录的 import 说明符，如 "./service/app.ipc.ts" */
    specifier: string;
}

export interface IpcScanResult {
    /** service/*.ipc.ts —— 命令 */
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
        const marker = suffix === IPC_SUFFIX ? 'thread' : 'defineThreadEvents';
        const names = new Set<string>();
        for (const node of source.statements) {
            if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) &&
                node.moduleSpecifier.text.replace(/\.ts$/, '') === '~/electron/thread/contract') {
                const bindings = node.importClause?.namedBindings;
                if (bindings && ts.isNamedImports(bindings)) for (const item of bindings.elements) {
                    if ((item.propertyName ?? item.name).text === marker) names.add(item.name.text);
                }
            }
        }
        const marked = source.statements.some(node => ts.isExportAssignment(node) && !node.isExportEquals &&
            ts.isCallExpression(node.expression) && ts.isIdentifier(node.expression.expression) &&
            names.has(node.expression.expression.text));
        if (names.size && !marked) throw new Error(`[ipc:scan] ${relative}: use export default ${marker}(...) directly; refusing an ambiguous main route`);
        found.push({ moduleName, file, specifier: `~/${relativeToRoot}`,
            ...(marked ? { mode: suffix === IPC_SUFFIX ? 'thread' as const : 'direct' as const } : {}) });
    }

    return found;
}

/**
 * 扫描 service/ 下的 *.ipc.ts 与 *.events.ts。
 *
 * 同类文件重名会直接抛错（不做静默覆盖）：分组名就是文件名，
 * 两个文件同名意味着通道名撞车，谁覆盖谁都是隐藏 bug。
 */
export function scanIpc(serviceDir = SERVICE_DIR): IpcScanResult {
    if (!fs.existsSync(serviceDir)) return { modules: [], events: [] };

    const files: string[] = [];
    collectFiles(serviceDir, files);
    files.sort(byPath);

    return {
        modules: scanKind(files, IPC_SUFFIX, "命令"),
        events: scanKind(files, EVENTS_SUFFIX, "事件"),
    };
}

/** 生成 ipc.modules.gen.ts 的内容 */
export function renderIpcModulesFile(scanned: IpcScanResult = scanIpc()): string {
    const imports = scanned.modules.flatMap((m, i) => m.mode === 'thread' ? [] : [`import m${i} from ${JSON.stringify(m.specifier)};`]).join("\n");
    const entries = scanned.modules.flatMap((m, i) => m.mode === 'thread' ? [] : [`    ${JSON.stringify(m.moduleName)}: m${i},`]).join("\n");
    const types = scanned.modules.map(m => `    ${JSON.stringify(m.moduleName)}: typeof import(${JSON.stringify(m.specifier)}).default;`).join('\n');
    const eventEntries = scanned.events
        .map((e) => `    ${JSON.stringify(e.moduleName)}: ${e.mode === 'direct' ? `import('~/electron/thread/contract.ts').DirectPayloads<typeof import(${JSON.stringify(e.specifier)}).default>` : `import(${JSON.stringify(e.specifier)}).Events`};`)
        .join("\n");

    return `// ⚠️ 本文件由 scripts/electron/ipc-scan.ts 自动生成，不要手改（改完跑下一行的命令）
//    bun scripts/electron/ipc-scan.ts
//
// 新增一个 IPC：在 service/ 下建一个文件，electron/ 与 preload 都不用改。
//   service/<group>.ipc.ts      export default { 方法名: 实现 }        → desktop.<group>.<方法名>()
//   service/<group>.events.ts   export type Events = { 事件名: 类型 }  → emit / events.<group>.<事件名>

${imports}

export const modules = {
${entries}
};

/** 渲染层用的命令类型：每个分组、每个方法的入参和返回值 */
export type IpcModules = {
${types}
};
export type DirectEventGroups = ${scanned.events.filter(e => e.mode === 'direct').map(e => JSON.stringify(e.moduleName)).join(' | ') || 'never'};
export type DirectEvents = Pick<IpcEvents, DirectEventGroups>;
export type MainEvents = Omit<IpcEvents, DirectEventGroups>;

/**
 * 事件契约（来自 service/ 下的 *.events.ts）。
 *
 * 两端都从这里推导：主进程 emit.<分组>.<事件名>(payload)、
 * 渲染层 events.<分组>.<事件名>((payload) => ...)。
 * 事件名写错、payload 字段读错，都是编译错误。
 */
export type IpcEvents = {
${eventEntries}
};
`;
}

export function renderRoutes(scanned = scanIpc()): string {
    return `// Generated: pure routing data, safe for renderer/main.\nexport const threadGroups: readonly string[] = ${JSON.stringify(scanned.modules.filter(m => m.mode === 'thread').map(m => m.moduleName))};\nexport const directGroups: readonly string[] = ${JSON.stringify(scanned.events.filter(m => m.mode === 'direct').map(m => m.moduleName))};\n`;
}

export function renderWorkers(scanned = scanIpc()): string {
    return `// Generated: ONLY imported by worker entry.\nexport const loaders: Record<string, () => Promise<{ default: Record<string, (...args: any[]) => unknown> }>> = {\n${scanned.modules.filter(m => m.mode === 'thread').map(m => `${JSON.stringify(m.moduleName)}: () => import(${JSON.stringify(m.specifier)}),`).join('\n')}\n};\n`;
}

/**
 * 把生成物写到磁盘。
 *
 * esbuild 打包时会用**当场重新扫描**的内容覆盖它（见 ipc-plugin.ts），
 * 写盘是为了 tsc / 编辑器 / `bun run build` 能读到。
 */
export function writeIpcModulesFile(): IpcScanResult {
    const scanned = scanIpc();
    fs.writeFileSync(IPC_MODULES_GEN, renderIpcModulesFile(scanned));
    fs.writeFileSync(path.join(ROOT, 'ipc.routes.gen.ts'), renderRoutes(scanned));
    fs.writeFileSync(path.join(ROOT, 'ipc.workers.gen.ts'), renderWorkers(scanned));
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
        const scanned = writeIpcModulesFile();
        const names = (list: ScannedFile[]): string => list.map((m) => m.moduleName).join(", ") || "（无）";
        console.log(`[ipc:scan] 已生成 ${path.relative(ROOT, IPC_MODULES_GEN)}`);
        console.log(`  命令 ${scanned.modules.length} 个分组: ${names(scanned.modules)}`);
        console.log(`  事件 ${scanned.events.length} 个分组: ${names(scanned.events)}`);
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exit(1);
    }
}
