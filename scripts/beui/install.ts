/**
 * beUI registry → 本仓库 的 vendoring 工具。
 *
 * beUI 只发 shadcn registry（没有运行时 npm 包），而本项目的 shadcn CLI 用不了
 * （无 Tailwind、无 components.json、clsx/tailwind-merge 语义也与 shadcn 默认不同），
 * 所以这里自己把 registry 的源码抓下来、按本仓库的目录与 import 规则落盘。
 *
 * 用法（script 名见 package.json）：
 *   bun run beui:install                     # 安装/更新下面的 CORE_ITEMS（不在表里的会被删掉）
 *   bun run beui:install -- --add dock,marquee,chat-app    # CORE + 指定 item
 *   bun run beui:install -- --only message,dock            # 只要这些（其余删掉）
 *   bun run beui:install -- --all            # registry 里每一个 item（124 个，会很吵）
 *   bun run beui:install -- --list           # 列出 registry 全部 item 与分组
 *   bun run beui:check                       # 只校验：本地文件有没有被手改 / 上游有没有变
 *   bun run beui:install -- --force          # 覆盖本地改动与 local-overrides
 *
 * 依赖闭包：item 之间的 import 会被递归拉齐（`message` 需要 message-bubble、
 * message-scroller、use-dismiss…），所以选中的集合是「我点名的 + 它们真正依赖的」。
 *
 * 落盘规则（registry 路径 → 仓库路径）：
 *   components/motion/**  → src/shared/ui/motion/**
 *   components/agents/**  → src/shared/ui/agents/**
 *   components/charts/**  → src/shared/ui/charts/**
 *   lib/**                → src/lib/**
 *
 * 生成时做的改写（每条都会写进文件头的 provenance 注释）：
 *   1. 删掉 Next.js 专用的 `"use client"` 指令（Rollup 会对它发 "Module level directives" 警告）；
 *   2. import 说明符补 `.ts`/`.tsx` 后缀（本仓库 lint 规则要求显式扩展名），
 *      并按上面的目录规则改写 `@/components/**`；
 *   3. Tailwind v4 的 CSS 变量简写 `x-(--v)` → `x-[--v]`（presetWind4 不认前者，实测）；
 *   4. `-skew-x-N` → `skew-x--N`（presetWind4 的负值写法不同，实测）。
 *
 * 不做的改写：颜色类名（bg-primary 等）依赖 uno.theme.ts + src/app/global.css 的 token，
 * 那两处才是「Tailwind 语义色在 UnoCSS 下能不能出 CSS」的关键。
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, posix } from 'node:path';

const REGISTRY_URL = 'https://beui.dev/r/registry.json';
const ITEM_URL = (name: string) => `https://beui.dev/r/${name}.json`;
const MANIFEST_PATH = 'scripts/beui/manifest.json';
const OVERRIDES_PATH = 'scripts/beui/local-overrides.json';

const ROOT_MAP: Array<[string, string]> = [
    ['components/motion/', 'src/shared/ui/motion/'],
    ['components/agents/', 'src/shared/ui/agents/'],
    ['components/charts/', 'src/shared/ui/charts/'],
    ['lib/', 'src/lib/'],
];

/**
 * 默认安装清单：够本项目（聊天 / agent 应用）直接用的那批，不是整个 registry。
 * 想多要什么就 `--add <slug>`；`--all` 才是全量。
 * 分三类：agents（AI/agent 组件）、agent 周边（在 registry 里属于 motion）、通用基础件。
 */
const CORE_ITEMS = [
    // AI / agent
    'message',
    'message-bubble',
    'streaming-response',
    'prompt-input',
    'context-meter',
    'agent-activity',
    'agent-progress',
    'reasoning-text',
    'thinking-shimmer',
    'todo-list',
    'tool-result',
    'tool-approval',
    'approval-card',
    'citations',
    'code-block',
    'file-diff',
    'image-generation',
    'ai-sidebar',
    'command-palette',
    'notification-stack',
    'dynamic-island',
    // 通用基础件
    'button-base',
    'button-stateful',
    'animated-badge',
    'loader',
    'tooltip',
    'popover',
    'select',
    'tabs',
    'switch',
    'checkbox',
    'input',
    'drawer',
    'bottom-sheet',
    'dock',
    'marquee',
    'animated-number',
    'text-shimmer',
    'bouncy-accordion',
    'table',
    'shared-layout-bg',
];

/** 把 import 说明符解析成 registry 路径（resolved 为「这个文件在不在」的判定）。 */
function resolveImport(spec: string, fromPath: string, has: (path: string) => boolean): string | undefined {
    const bases = spec.startsWith('@/') ? [spec.slice(2)] : [posix.normalize(posix.join(posix.dirname(fromPath), spec))];
    for (const base of bases) {
        for (const ext of ['.tsx', '.ts']) {
            if (has(base + ext)) return base + ext;
        }
        for (const ext of ['.tsx', '.ts']) {
            if (has(`${base}/index${ext}`)) return `${base}/index${ext}`;
        }
    }
    return undefined;
}

/** 抽出一个文件里所有本仓库内部的 import 说明符（`@/...` 与相对路径）。 */
function importSpecifiers(content: string): string[] {
    const out: string[] = [];
    for (const match of content.matchAll(/(?:from\s+|import\(\s*)["']([^"']+)["']/g)) {
        const spec = match[1];
        if (spec.startsWith('@/') || spec.startsWith('.')) out.push(spec);
    }
    return out;
}

interface RegistryItem {
    name: string;
    type: string;
    title: string;
    description: string;
    dependencies?: string[];
    files?: Array<{ path: string; type: string; target?: string; content?: string }>;
}

interface FetchedItem extends RegistryItem {
    /** 整个 item JSON 的 sha256（用来发现上游更新）。 */
    sha256: string;
    files: Array<{ path: string; type: string; target?: string; content: string }>;
}

interface ManifestFile {
    registryPath: string;
    repoPath: string;
    sha256: string;
}

interface Manifest {
    registry: string;
    items: Record<string, { upstreamSha256: string; files: ManifestFile[] }>;
}

// ---------------------------------------------------------------- 参数

const argv = process.argv.slice(2);
const hasFlag = (name: string) => argv.includes(`--${name}`);
const flagValue = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
};

const opts = {
    list: hasFlag('list'),
    check: hasFlag('check'),
    force: hasFlag('force'),
    all: hasFlag('all'),
    only: splitList(flagValue('only')),
    add: splitList(flagValue('add')),
};

function splitList(value: string | undefined): string[] {
    return (value ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
}

// ---------------------------------------------------------------- 工具

const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

function mapPath(registryPath: string): string | undefined {
    for (const [from, to] of ROOT_MAP) {
        if (registryPath.startsWith(from)) return to + registryPath.slice(from.length);
    }
    return undefined;
}

async function getJson<T>(url: string, attempt = 1): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) {
        if (attempt < 3) {
            await Bun.sleep(300 * attempt);
            return getJson<T>(url, attempt + 1);
        }
        throw new Error(`${res.status} ${res.statusText} for ${url}`);
    }
    return (await res.json()) as T;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
    const out: R[] = [];
    let cursor = 0;
    async function worker(): Promise<void> {
        while (cursor < items.length) {
            const index = cursor++;
            out[index] = await fn(items[index]);
        }
    }
    const workers: Array<Promise<void>> = [];
    for (let i = 0; i < Math.min(limit, items.length); i++) workers.push(worker());
    await Promise.all(workers);
    return out;
}

/** 读 JSON 配置文件；文件不存在或坏了都退回默认值，不让工具因为一个坏文件整个挂掉。 */
async function readJson<T>(path: string, fallback: T): Promise<T> {
    if (!existsSync(path)) return fallback;
    try {
        return JSON.parse(await readFile(path, 'utf8')) as T;
    } catch (error) {
        console.warn(`! ${path} 解析失败，按默认值处理：${String(error)}`);
        return fallback;
    }
}

/** 删空目录：从文件所在目录往上走，遇到非空（或已不存在）就停。只清到 src/scripts 一层。 */
async function pruneEmptyDirs(dir: string): Promise<void> {
    let current = dir;
    while (current && current !== '.' && current !== 'src' && current !== 'scripts') {
        try {
            await rmdir(current);
        } catch {
            return;
        }
        current = dirname(current);
    }
}

// ---------------------------------------------------------------- 拉取

async function fetchAllItemContents(items: RegistryItem[]): Promise<Map<string, FetchedItem>> {
    const fetched = await mapLimit(items, 8, async (item) => {
        const raw = await getJson<RegistryItem>(ITEM_URL(item.name));
        return {
            ...raw,
            sha256: sha(JSON.stringify(raw)),
            files: (raw.files ?? []).map((f) => ({ ...f, content: f.content ?? '' })),
        } as FetchedItem;
    });
    return new Map(fetched.map((item) => [item.name, item]));
}

/**
 * registry 里同一个文件被多个 item 各带一份（内容只差首行的 beui.dev 注释）。
 * 归属规则：优先「item 名 == 文件名/目录名」的那一份，否则取第一个，保证结果稳定。
 */
function pickFileContents(items: FetchedItem[]): Map<string, { content: string; from: string }> {
    const chosen = new Map<string, { content: string; from: string }>();
    const normalize = (c: string) =>
        c
            .split('\n')
            .filter((line) => !line.trim().startsWith('// beui.dev/'))
            .join('\n')
            .trim();

    for (const item of items) {
        for (const file of item.files) {
            const current = chosen.get(file.path);
            if (!current) {
                chosen.set(file.path, { content: file.content, from: item.name });
                continue;
            }
            if (normalize(current.content) !== normalize(file.content)) {
                throw new Error(`上游同名文件内容冲突：${file.path}（${current.from} vs ${item.name}）`);
            }
            const stem = file.path
                .split('/')
                .pop()!
                .replace(/\.tsx?$/, '');
            const parent = file.path.split('/').slice(-2)[0];
            const isOwner = (name: string) => name === stem || name === parent;
            const better =
                isOwner(item.name) && !isOwner(current.from)
                    ? true
                    : !isOwner(current.from) && isOwner(item.name) === false && item.name < current.from;
            // 没人是「同名作者」时，取 item 名字典序最小的那份，结果与遍历顺序无关
            if (better) chosen.set(file.path, { content: file.content, from: item.name });
        }
    }
    return chosen;
}

// ---------------------------------------------------------------- 改写

const DEVIATION_DOC = [
    '去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）',
    'import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**',
    'Tailwind v4 变量简写 x-(--v) 改写为 x-[--v]（presetWind4 不认简写，实测）',
    '-skew-x-N / -skew-y-N 改写为 skew-x--N / skew-y--N（presetWind4 的负值写法不同，实测）',
    '去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，' +
        '留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）',
];

/**
 * 生成的 provenance 只依赖 registry 元数据与文件路径，**不依赖本次装了哪些 item**，
 * 否则同一份文件在不同安装集合下会生成不同内容，--check 就会把没动过的文件报成「本地已改动」。
 */
function provenanceFor(registryPath: string, allItems: RegistryItem[]): string {
    const stem = registryPath
        .split('/')
        .pop()!
        .replace(/\.tsx?$/, '');
    const owner = allItems.find((item) => item.name === stem && item.files?.some((file) => file.path === registryPath));
    if (owner) return `${owner.name} · ${ITEM_URL(owner.name)}`;
    return `registry:${registryPath} · ${REGISTRY_URL}`;
}

interface TransformResult {
    content: string;
    applied: string[];
}

function transform(
    content: string,
    registryPath: string,
    fileMap: Map<string, { content: string; from: string }>,
    provenance: string,
): TransformResult {
    const applied = new Set<string>();

    // 1. "use client" 与上游首行的 beui.dev 注释（后者会破坏生成确定性，见 DEVIATION_DOC）
    const kept = content.split('\n').filter((line) => {
        if (/^\s*["']use client["'];?\s*$/.test(line)) {
            applied.add(DEVIATION_DOC[0]);
            return false;
        }
        if (line.trim().startsWith('// beui.dev/')) {
            applied.add(DEVIATION_DOC[4]);
            return false;
        }
        return true;
    });
    const stripped = kept.join('\n');

    // 2. import 说明符
    let rewritten = stripped.replace(/(from\s+|import\(\s*)(["'])([^"']+)\2/g, (whole, prefix: string, quote: string, spec: string) => {
        if (!spec.startsWith('@/') && !spec.startsWith('.')) return whole;
        const resolved = spec === '@/lib/utils' ? 'lib/utils' : resolveImport(spec, registryPath, (p) => fileMap.has(p));
        if (!resolved) throw new Error(`无法解析 import：${spec}（来自 ${registryPath}）`);
        const target = resolved === 'lib/utils' ? '@/lib/utils.ts' : mapPath(resolved)!.replace(/^src\//, '@/');
        applied.add(DEVIATION_DOC[1]);
        return `${prefix}${quote}${target}${quote}`;
    });

    // 3. Tailwind v4 的 `x-(--v)` 简写
    const before3 = rewritten;
    rewritten = rewritten.replace(/([a-z][a-z0-9-]*-)\((--[A-Za-z0-9_-]+)\)/g, '$1[--$2]');
    if (rewritten !== before3) applied.add(DEVIATION_DOC[2]);

    // 4. 负值 skew
    const before4 = rewritten;
    rewritten = rewritten.replace(/(?<![\w-])-skew-([xy])-(\d+)/g, 'skew-$1--$2');
    if (rewritten !== before4) applied.add(DEVIATION_DOC[3]);

    const header = [
        `// beUI registry · ${provenance}`,
        '// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。',
        ...(applied.size ? ['// 相对上游的改写：', ...DEVIATION_DOC.filter((d) => applied.has(d)).map((d) => `//   - ${d}`)] : []),
        '',
    ].join('\n');

    return { content: `${header}${rewritten.replace(/^\n+/, '')}`, applied: [...applied] };
}

// ---------------------------------------------------------------- 主流程

/**
 * 把一个「选中的 item 集合」扩成「能自洽编译的 item 集合」：
 * 逐个把内部 import 解析到 registry 路径，再把提供该路径的 item 加进来，直到不再变。
 * 解析不到的 import（例如某个 item 依赖没被 registry 收录的文件）留给落盘阶段报错。
 */
async function fetchWithClosure(allItems: RegistryItem[], wanted: string[]): Promise<Map<string, FetchedItem>> {
    const pathOwners = new Map<string, string[]>();
    const byName = new Map(allItems.map((item) => [item.name, item]));
    for (const item of allItems) {
        for (const file of item.files ?? []) {
            const owners = pathOwners.get(file.path) ?? [];
            owners.push(item.name);
            pathOwners.set(file.path, owners);
        }
    }

    /**
     * 一个文件往往被好几个 item 各带一份（`lib/utils.ts` 在 123 个 item 里都有，
     * 组件也会被 block 级 item 打包带上）。所以不能「谁有就跟谁」——那会把 124 个
     * item 全部拖进来（实测过）。规则：
     *   - lib/** 是公共基础设施，不靠它做闭包（缺了会在落盘阶段掊出来）；
     *   - 优先「item 名 == 文件名/目录名」的那个（真正的作者）；
     *   - 都不匹配时取文件数最少的那个，避免为一个文件拖进整个 chat-app。
     */
    const ownerFor = (target: string): string[] => {
        if (target.startsWith('lib/')) return [];
        const candidates = pathOwners.get(target) ?? [];
        if (candidates.length <= 1) return candidates;
        const stem = target
            .split('/')
            .pop()!
            .replace(/\.tsx?$/, '');
        const parent = target.split('/').slice(-2)[0];
        const named = candidates.filter((name) => name === stem || name === parent);
        if (named.length) return named;
        return [...candidates]
            .sort((a, b) => (byName.get(a)?.files?.length ?? 0) - (byName.get(b)?.files?.length ?? 0) || a.localeCompare(b))
            .slice(0, 1);
    };

    const fetched = new Map<string, FetchedItem>();
    const known = new Set<string>();
    const queue = [...wanted];
    while (queue.length) {
        const batch = queue.splice(0, queue.length).filter((name) => !fetched.has(name));
        if (!batch.length) break;
        const justFetched = await fetchAllItemContents(batch.map((name) => byName.get(name)!));
        for (const item of justFetched.values()) {
            fetched.set(item.name, item);
            for (const file of item.files) known.add(file.path);
        }
        for (const item of justFetched.values()) {
            for (const file of item.files) {
                for (const spec of importSpecifiers(file.content)) {
                    const target = resolveImport(spec, file.path, (p) => known.has(p));
                    if (!target) continue;
                    for (const owner of ownerFor(target)) {
                        if (!fetched.has(owner)) queue.push(owner);
                    }
                }
            }
        }
    }
    return fetched;
}

async function main() {
    const registry = await getJson<{ items: RegistryItem[] }>(REGISTRY_URL);
    const allItems = registry.items;

    if (opts.list) {
        for (const item of allItems) {
            const group = item.files?.[0]?.path.split('/')[1] ?? '?';
            console.log(`${item.name.padEnd(26)} [${group.padEnd(7)}] ${item.title}`);
        }
        console.log(`\n共 ${allItems.length} 个 item（${REGISTRY_URL}）`);
        return;
    }

    const overrides = await readJson<Record<string, string>>(OVERRIDES_PATH, {});
    const manifest = await readJson<Manifest>(MANIFEST_PATH, { registry: REGISTRY_URL, items: {} });

    const wanted = opts.all ? allItems.map((i) => i.name) : [...new Set([...(opts.only.length ? opts.only : CORE_ITEMS), ...opts.add])];
    const missing = wanted.filter((name) => !allItems.some((i) => i.name === name));
    if (missing.length) throw new Error(`registry 里没有这些 slug：${missing.join(', ')}`);

    // 依赖闭包：item 之间互相 import（message → message-bubble/message-scroller/…），
    // 手动维护那是自找麻烦，这里按 import 递归拉齐。
    const fetched = await fetchWithClosure(allItems, wanted);
    // allFetched 只用于「上游 item 是否变了」（按整份 item JSON 算 hash）；
    // 生成内容用的 fileMap 必须只来自本次选中集合，否则 --check 算出来的内容和
    // 真正安装时写的内容就不是同一个函数输入，会误报「本地已改动」。
    const allFetched = opts.check ? await fetchAllItemContents(allItems) : fetched;
    const fileMap = pickFileContents([...fetched.values()]);

    // registry 里 lib/utils.ts 是 clsx+twMerge；本仓库确实需要它（124 个组件都按
    // 「后写的类覆盖同名默认类」的语义写），所以照上游生成，只加 provenance 头。
    // 每个 registry 路径只落一份：registry 里大量 item 各自带一份 lib/*.ts（内容只差首行注释），
    // 选其中一份作为规范内容（pickFileContents 的归属规则），避免同一文件被来回覆写。
    const uniquePaths = new Set<string>();
    for (const item of fetched.values()) for (const file of item.files) uniquePaths.add(file.path);

    const planned = new Map<string, { repoPath: string; content: string }>();
    for (const registryPath of [...uniquePaths].sort()) {
        const repoPath = mapPath(registryPath);
        if (!repoPath) throw new Error(`registry 路径没有落盘规则：${registryPath}`);
        if (overrides[repoPath] && !opts.force) continue;
        const canonical = fileMap.get(registryPath);
        if (!canonical) throw new Error(`没有拿到文件内容：${registryPath}`);
        const { content } = transform(canonical.content, registryPath, fileMap, provenanceFor(registryPath, allItems));
        planned.set(registryPath, { repoPath, content });
    }

    const perItem = new Map<string, ManifestFile[]>();
    for (const item of fetched.values()) {
        perItem.set(
            item.name,
            item.files.map((file) => {
                const repoPath = mapPath(file.path);
                if (!repoPath) throw new Error(`registry 路径没有落盘规则：${file.path}`);
                const content = planned.get(file.path)?.content;
                return { registryPath: file.path, repoPath, sha256: sha(content ?? file.content) };
            }),
        );
    }

    if (opts.check) {
        let dirty = 0;
        let stale = 0;
        for (const [name, record] of perItem) {
            const upstreamSha = allFetched.get(name)?.sha256;
            if (upstreamSha && manifest.items[name] && manifest.items[name].upstreamSha256 !== upstreamSha) {
                console.log(`↑ 上游已更新：${name}`);
                stale++;
            }
            for (const file of record) {
                if (!existsSync(file.repoPath)) {
                    console.log(`✗ 文件缺失：${file.repoPath}（${name}）`);
                    dirty++;
                    continue;
                }
                const onDisk = sha(await readFile(file.repoPath, 'utf8'));
                if (onDisk !== file.sha256) {
                    const isOverride = Boolean(overrides[file.repoPath]);
                    console.log(
                        `${isOverride ? '•' : '✗'} 本地已改动：${file.repoPath}${isOverride ? '（在 local-overrides.json 里，属预期）' : ''}`,
                    );
                    if (!isOverride) dirty++;
                }
            }
        }
        console.log(`\n上游有更新：${stale} 个 item；本地改动：${dirty} 个文件（另有 ${Object.keys(overrides).length} 个受保护文件）`);
        return;
    }

    // 写入（先比对，只在内容真的不同时落盘，避免无谓的 diff 噪音）
    const written: string[] = [];
    for (const { repoPath, content } of planned.values()) {
        const current = existsSync(repoPath) ? await readFile(repoPath, 'utf8') : undefined;
        if (current === content) continue;
        if (current !== undefined && !opts.force) {
            const previous = Object.values(manifest.items)
                .flatMap((entry) => entry.files)
                .find((f) => f.repoPath === repoPath);
            if (previous && sha(current) !== previous.sha256) {
                console.log(`! 跳过（本地有改动，用 --force 覆盖）：${repoPath}`);
                continue;
            }
        }
        await mkdir(dirname(repoPath), { recursive: true });
        await writeFile(repoPath, content);
        written.push(repoPath);
    }

    // 清理：不再需要的 item 连同它的文件一起删掉（只删与清单 sha 一致的文件，
    // 手改过的、或其他 item 仍在用的公共文件都留着）。
    const keptPaths = new Set([...planned.values()].map((file) => file.repoPath));
    const removed: string[] = [];
    for (const [name, entry] of Object.entries(manifest.items)) {
        if (perItem.has(name)) continue;
        for (const file of entry.files) {
            if (keptPaths.has(file.repoPath) || overrides[file.repoPath]) continue;
            if (!existsSync(file.repoPath)) continue;
            const onDisk = sha(await readFile(file.repoPath, 'utf8'));
            if (onDisk !== file.sha256 && !opts.force) {
                console.log(`! 保留（本地改过，未随 item 删除）：${file.repoPath}`);
                continue;
            }
            await rm(file.repoPath);
            removed.push(file.repoPath);
        }
        delete manifest.items[name];
    }
    for (const file of removed) await pruneEmptyDirs(dirname(file));

    for (const [name, record] of perItem) {
        manifest.items[name] = { upstreamSha256: allFetched.get(name)?.sha256 ?? '', files: record };
    }
    manifest.items = Object.fromEntries(Object.entries(manifest.items).sort(([a], [b]) => a.localeCompare(b)));
    await mkdir(dirname(MANIFEST_PATH), { recursive: true });
    await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);

    console.log(
        `\n已处理 ${fetched.size} 个 item（含依赖闭包）：新写/更新 ${written.length} 个文件，删除 ${removed.length} 个文件，清单共 ${Object.keys(manifest.items).length} 个 item。`,
    );
    if (written.length) console.log(written.map((p) => `  + ${p}`).join('\n'));
    if (removed.length) console.log(removed.map((p) => `  - ${p}`).join('\n'));
}

await main();
