import type { IpcEvents, IpcModules } from '~/service.generated.ts';
import { directGroups, threadGroups } from '~/service.generated.ts';
import { DirectClient } from './direct-client.ts';
import type { JobId, RemoteJob, RemoteMethod } from '~/electron/thread/contract.ts';

export type { RemoteJob, TaskCursor, JobConnectionState } from '~/electron/thread/contract.ts';

const clients = new Map<string, DirectClient>();
const nonces = new Map<string, string>();
function client(group: string): DirectClient {
    let direct = clients.get(group);
    if (!direct) {
        const request = () => {
            const nonce = crypto.randomUUID();
            nonces.set(group, nonce);
            window.waliIpc?.requestThreadPort(group, nonce);
        };
        direct = new DirectClient(10_000, request);
        clients.set(group, direct);
        direct.ensureConnected();
    }
    return direct;
}
if (typeof window !== 'undefined' && window.waliIpc) {
    const receivePort = (event: MessageEvent) => {
        const group = event.data?.group;
        if (event.source !== window || !nonces.has(group) || event.data?.nonce !== nonces.get(group)) return;
        if (event.data.type === 'wali:thread-port' && event.ports[0]) clients.get(group)?.connect(event.ports[0]);
        if (event.data.type === 'wali:thread-disconnected') clients.get(group)?.connectionFailed();
    };
    window.addEventListener('message', receivePort);
    import.meta.hot?.dispose(() => {
        window.removeEventListener('message', receivePort);
        for (const direct of clients.values()) direct.dispose();
    });
}

/**
 * 渲染层的 IPC 客户端 —— 唯一知道"通道名怎么拼"的地方。
 *
 * .main.ts 模块经 invoke/handle；.worker.ts 模块的普通调用、任务提交、私有流和广播
 * 经 renderer—模块 utility 的 Port，不经过 main 逐条转发：
 *
 *   const info = await desktop.app.info();
 *   const job = await desktop.automation.produce('text', 3);
 *   const off = job.events.item(payload => console.log(payload));
 *   await job.result; off();
 *
 * 类型来自 service/** 实现与事件契约，所以：
 *   - 没有手写字符串，也没有手写方法签名
 *   - 分组名/方法名/事件名写错 → 编译报错；参数或 payload 字段错 → 编译报错
 *   - 改了主进程的函数签名或事件 payload，这里立刻报错
 *
 * `import type` 是必须的：那条类型链会走到 service/ 里 import electron / node:sqlite 的模块，
 * 靠类型擦除保证它们**不会**被打进渲染层产物（打包时 platform=browser 已验证零残留）。
 */

/** 普通结果 Promise；task 方法注入 signal 并返回远程句柄。 */
type Method<M extends keyof IpcModules, K extends keyof IpcModules[M]> = M extends keyof IpcEvents
    ? RemoteMethod<IpcModules[M][K], IpcEvents[M]>
    : RemoteMethod<IpcModules[M][K]>;

/** `desktop.<分组>.<方法>(...业务参数)` */
export type DesktopClient = {
    [M in keyof IpcModules]: {
        [K in keyof IpcModules[M]]: Method<M, K>;
    };
};

/** 事件订阅者：`events.<分组>.<事件>((payload) => ...)` → 取消订阅函数 */
export type EventSubscriber<E> = {
    [G in keyof E]: {
        [K in keyof E[G]]: (listener: (payload: E[G][K]) => void) => () => void;
    };
};

/** Reconnect by the framework-generated id. An ordinary string carries no type proof. */
export function recoverJob<R, E, S>(id: JobId<R, E, S>): Promise<RemoteJob<R, E, S>>;
export function recoverJob(id: string): Promise<RemoteJob>;
export function recoverJob(id: string): Promise<RemoteJob> {
    const parts = id.split('/');
    let group: string;
    try {
        group = decodeURIComponent(parts[1]);
    } catch {
        return Promise.reject(Object.assign(new Error('INVALID_JOB_ID'), { code: 'INVALID_JOB_ID' }));
    }
    if (parts.length !== 4 || parts[0] !== 'wali-job' || !threadGroups.includes(group))
        return Promise.reject(Object.assign(new Error('INVALID_JOB_ID'), { code: 'INVALID_JOB_ID' }));
    if (typeof window === 'undefined' || !window.waliIpc)
        return Promise.reject(Object.assign(new Error('NOT_DESKTOP'), { code: 'NOT_DESKTOP' }));
    return client(group).watch(id);
}

/** Observe utility-process connectivity without polling or forwarding every message through main. */
export function observeThreadConnection(group: keyof IpcModules, listener: (connected: boolean) => void): () => void {
    if (typeof window === 'undefined' || !window.waliIpc) return () => {};
    return client(group).observeConnection(listener);
}

export function isThreadConnected(group: keyof IpcModules): boolean {
    return clients.get(group)?.connected ?? false;
}

/** 是否跑在 Electron 壳里（浏览器里 `bun run dev` 是 false，preload 还没执行） */
export const isDesktop = typeof window !== 'undefined' && window.waliIpc !== undefined;

/** 当前平台，浏览器里是 undefined */
export const platform = window.waliIpc?.platform;

export const desktop: DesktopClient = new Proxy({} as DesktopClient, {
    get: (_target, moduleName: string) =>
        new Proxy({} as Record<string, unknown>, {
            get:
                (_methods, methodName: string) =>
                (...args: unknown[]): Promise<unknown> => {
                    const bridge = window.waliIpc;
                    if (!bridge) {
                        return Promise.reject(
                            new Error(`[ipc] 不在 Electron 壳里，${moduleName}.${methodName}() 无法调用（请用 bun run dev:electron 启动）`),
                        );
                    }
                    if (threadGroups.includes(moduleName)) return client(moduleName).call(moduleName, methodName, args);
                    return bridge.invoke(`${moduleName}:${methodName}:ipc`, ...args);
                },
        }),
});

/**
 * 事件订阅的**引用计数注册表**。
 *
 * 同一个事件被多个组件订阅时（很常见），这里只向 preload 注册**一个**监听，
 * 再分发给所有订阅者；最后一个订阅者退订时才摘掉。
 *
 * 这样避免了"每个组件各自 ipcRenderer.on 一遍"带来的问题：
 *   - N 个组件 = N 个监听器，每次事件多跑 N 次桥接调用
 *   - 某个组件忘了 return cleanup 就会泄漏，且很难发现
 * 组件侧仍然只写一个 useEffect，语义不变。
 */
type IpcListener = (payload: unknown) => void;

interface ChannelEntry {
    listeners: Set<IpcListener>;
    detach: () => void;
}

const channels = new Map<string, ChannelEntry>();

function subscribeChannel(channel: string, listener: IpcListener): () => void {
    if (directGroups.includes(channel.split(':')[0])) return client(channel.split(':')[0]).subscribe(channel, listener);
    let entry = channels.get(channel);
    if (!entry) {
        const listeners = new Set<IpcListener>();
        // 先复制再遍历：某个监听里同步退订不会打断本次分发
        const detach =
            window.waliIpc?.on(channel, (payload) => {
                for (const current of [...listeners]) current(payload);
            }) ?? (() => {});
        entry = { listeners, detach };
        channels.set(channel, entry);
    }

    // Registration identity is not callback identity: two consumers may share a function.
    const wrapped: IpcListener = (payload) => listener(payload);
    entry.listeners.add(wrapped);

    return () => {
        const current = channels.get(channel);
        if (current !== entry) return;
        current.listeners.delete(wrapped);
        if (current.listeners.size === 0) {
            current.detach();
            channels.delete(channel);
        }
    };
}

export const events: EventSubscriber<IpcEvents> = new Proxy({} as EventSubscriber<IpcEvents>, {
    get: (_target, group: string) =>
        new Proxy({} as Record<string, unknown>, {
            get:
                (_group, event: string) =>
                (listener: IpcListener): (() => void) =>
                    subscribeChannel(`${group}:${event}:events`, listener),
        }),
});
