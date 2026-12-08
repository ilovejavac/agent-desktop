/**
 * 后台池拓扑。
 *
 * 一个池 = 一个 Electron utility 桥接 + 一个 Bun 子进程 + 进程内 worker 线程。多个业务模块可以共用一个池，
 * 它们共享同一个进程和同一批线程——因此**没有进程级隔离**，一个模块崩溃会带走同池的其它模块。
 * 需要独立故障域的模块（例如重计算）单独占一个池。
 *
 * 只有两个维度：`minWorkers` 常驻线程数、`maxWorkers` 线程上限。
 * 并发能力由「worker 数 × 每个 worker 能背几个」推导，没有独立的并发旋钮：
 * task 上限 = task 可用 worker 数 × `tasksPerWorker`；普通函数一个 worker 只跑一个。
 */
export interface PoolConfig {
    minWorkers: number;
    maxWorkers: number;
    /**
     * V8 运行时可用的每 worker 堆上限，Bun 当前忽略此选项。
     *
     * 不给上限时 V8 按整机内存估算堆大小，RSS 会随一次大任务长期抬升
     * （实测同一个模块 4 个 worker：默认每个 +65MB，限制后 +1.2MB）。
     */
    workerLimits?: {
        maxOldGenerationSizeMb: number;
        maxYoungGenerationSizeMb: number;
    };
    /**
     * task 是否也按「全忙才扩容」铺到新线程。
     *
     * 默认 false：task 大多长生命、以 await I/O 为主，铺开线程不增加吞吐，只增加内存，
     * 所以同一个模块的 task 会尽量聚在同一个 worker 上，单 worker 到阈值后才换下一个。
     * 纯 CPU 的批量任务可以设 true，换取真并行。
     */
    spreadTasks?: boolean;
    /**
     * 单个 worker 同时承载多少个 task。
     *
     * 实测（2KB/条、20ms 间隔，比真实 AI 流重两个数量级）：单 worker 跑 1–12 个流式 task，
     * 事件间隔偏差都在 1.4–1.6ms；16 个开始升到 2.2ms，32 个 3.0ms、CPU 20%。
     * 默认 4：远低于拐点，同时让 8 个并发 task 分摊到 2 个 worker，避免一个 CPU 型任务拖住全部。
     */
    tasksPerWorker?: number;
    /** 普通函数最多占 maxWorkers - reservedForTasks 个，保证 task 永远有位置。 */
    reservedForTasks?: number;
    /** task 最多占 maxWorkers - reservedForPlain 个，保证普通函数永远有位置。 */
    reservedForPlain?: number;
    /**
     * 懒启动：启动时不 fork 这个池的 utilityProcess，等第一次连接（第一次实际调用）才起。
     * 配合 `minWorkers: 0` 就是「用到才起进程、用完连 worker 都不留」。
     */
    lazy?: boolean;
}

const MB = (maxOldGenerationSizeMb: number, maxYoungGenerationSizeMb = 16) => ({
    maxOldGenerationSizeMb,
    maxYoungGenerationSizeMb,
});

/** 普通业务模块共用的池；没有显式归属的模块都落在这里。 */
export const SHARED_POOL = 'shared';

export const DEFAULT_POOL: PoolConfig = {
    minWorkers: 3,
    maxWorkers: 6,
    workerLimits: MB(256),
    // 业务 task 基本是 AI 流式/长任务，await 期间不占 CPU：让它们聚在现有 worker 上。
    spreadTasks: false,
    // 实测单 worker 背 1–12 个流式 task 都稳（偏差 1.4–1.6ms），拐点在 12–16；取 6 更保守。
    tasksPerWorker: 6,
    reservedForTasks: 1,
    reservedForPlain: 1,
};

const POOLS: Record<string, PoolConfig> = {
    [SHARED_POOL]: DEFAULT_POOL,
    chatRuntime: { minWorkers: 1, maxWorkers: 1, lazy: true },
    textFile: { minWorkers: 0, maxWorkers: 1, lazy: true },
    // 着色是低频功能：进程懒启动，常驻 worker 为 0，第一次着色才 fork 进程 + 起 worker；
    // 空闲后 worker 全部回收（进程留着，下次省掉 fork 的 100-300ms）。
    highlight: { minWorkers: 0, maxWorkers: 2, lazy: true, workerLimits: MB(128, 8), reservedForTasks: 0, reservedForPlain: 0 },
    // Electron 压力夹具要求真实的物理扇出和真实排队。
    probe: { minWorkers: 1, maxWorkers: 10, workerLimits: MB(128, 8), reservedForTasks: 0, reservedForPlain: 0 },
    // 测试夹具 stream 用模块级计数器记录已完成数量；模块级状态在共享池里是「每 worker 一份」，
    // 所以它必须独占一个池（真实业务模块同理：有模块级可变状态就要单独成池）。
    stream: { minWorkers: 1, maxWorkers: 1, workerLimits: MB(128, 8), reservedForTasks: 0, reservedForPlain: 0 },
};

/** 模块 → 池。没有列出的模块进共享池。 */
const MODULE_POOLS: Record<string, string> = {
    chatRuntime: 'chatRuntime',
    actions: 'chatRuntime',
    textFile: 'textFile',
    attachment: 'textFile',
    // 着色单独成池：tokens() 是普通调用，且每个 worker 会缓存一份 Shiki。
    // 放进 shared 会被多个常驻 worker 各加载一份，内存反而更高。
    highlight: 'highlight',
    probe: 'probe',
    stream: 'stream',
};

export function poolIdFor(moduleName: string): string {
    return MODULE_POOLS[moduleName] ?? SHARED_POOL;
}

export function poolFor(poolId: string): PoolConfig {
    return POOLS[poolId] ?? DEFAULT_POOL;
}

/** 只返回真实存在的池：没有任何模块归属的池不应该被 fork。 */
export function poolIdsFor(moduleNames: readonly string[]): string[] {
    return [...new Set(moduleNames.map(poolIdFor))].sort();
}

/** 某个池承载哪些模块。Bun 池用它来校验事件频道归属。 */
export function groupsOfPool(poolId: string, moduleNames: readonly string[]): string[] {
    return moduleNames.filter((name) => poolIdFor(name) === poolId);
}
