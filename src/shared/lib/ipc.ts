import type { IpcEvents, IpcModules } from "~/ipc.modules.gen.ts";
import { threadGroups, directGroups } from '~/ipc.routes.gen.ts';
import { DirectClient } from './direct-client.ts';

const nonce = typeof window !== 'undefined' && window.waliIpc ? crypto.randomUUID() : '';
const requestPort = () => window.waliIpc?.requestThreadPort(nonce);
const direct = new DirectClient(10_000, requestPort);
if (typeof window !== 'undefined' && window.waliIpc) {
    const receivePort = (event: MessageEvent) => {
        if (event.source !== window || event.data?.nonce !== nonce) return;
        if (event.data.type === 'wali:thread-port' && event.ports[0]) direct.connect(event.ports[0]);
        if (event.data.type === 'wali:thread-disconnected') direct.disconnect();
    };
    window.addEventListener('message', receivePort);
    requestPort();
    import.meta.hot?.dispose(() => {
        window.removeEventListener('message', receivePort);
        direct.disconnect();
    });
}

/**
 * 渲染层的 IPC 客户端 —— 唯一知道"通道名怎么拼"的地方。
 *
 * 两套 API，都不写字符串：
 *
 *   命令（渲染层 → 主进程，等结果）
 *       import { desktop } from "@/shared/lib/ipc.ts";
 *       await desktop.app.ping();
 *       await desktop.automation.produce(jobId, text, count);
 *
 *   事件（主进程 → 渲染层，可能多次、流式）
 *       import { events } from "@/shared/lib/ipc.ts";
 *       useEffect(() => events.automation.item((payload) => { ... }), []);
 *
 * 类型来自主进程的真实实现与事件契约（service/**），所以：
 *   - 没有手写字符串，也没有手写方法签名
 *   - 分组名/方法名/事件名写错 → 编译报错；参数或 payload 字段错 → 编译报错
 *   - 改了主进程的函数签名或事件 payload，这里立刻报错
 *
 * `import type` 是必须的：那条类型链会走到 service/ 里 import electron / node:sqlite 的模块，
 * 靠类型擦除保证它们**不会**被打进渲染层产物（打包时 platform=browser 已验证零残留）。
 */

/** 主进程返回什么，渲染层就 await 什么 —— 同步返回值也统一包成 Promise（invoke 本身就是异步的） */
type Asyncify<F> = F extends (...args: infer A) => infer R ? (...args: A) => Promise<Awaited<R>> : never;

/** 命令客户端：`desktop.<分组>.<方法>(...参数)` → Promise<返回值> */
export type DesktopClient = {
    [M in keyof IpcModules]: {
        [K in keyof IpcModules[M]]: Asyncify<IpcModules[M][K]>;
    };
};

/** 事件订阅者：`events.<分组>.<事件>((payload) => ...)` → 取消订阅函数 */
export type EventSubscriber<E> = {
    [G in keyof E]: {
        [K in keyof E[G]]: (listener: (payload: E[G][K]) => void) => () => void;
    };
};

/** 是否跑在 Electron 壳里（浏览器里 `bun run dev` 是 false，preload 还没执行） */
export const isDesktop = typeof window !== "undefined" && window.waliIpc !== undefined;

/** 当前平台，浏览器里是 undefined */
export const platform = window.waliIpc?.platform;

export const desktop: DesktopClient = new Proxy({} as DesktopClient, {
    get: (_target, moduleName: string) =>
        new Proxy({} as Record<string, unknown>, {
            get: (_methods, methodName: string) =>
                (...args: unknown[]): Promise<unknown> => {
                    const bridge = window.waliIpc;
                    if (!bridge) {
                        return Promise.reject(
                            new Error(
                                `[ipc] 不在 Electron 壳里，${moduleName}.${methodName}() 无法调用（请用 bun run dev:electron 启动）`,
                            ),
                        );
                    }
                    if (threadGroups.includes(moduleName)) return direct.call(moduleName, methodName, args);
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
    if (directGroups.includes(channel.split(':')[0])) return direct.subscribe(channel, listener);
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

    entry.listeners.add(listener);

    return () => {
        const current = channels.get(channel);
        if (!current) return;
        current.listeners.delete(listener);
        if (current.listeners.size === 0) {
            current.detach();
            channels.delete(channel);
        }
    };
}

export const events: EventSubscriber<IpcEvents> = new Proxy({} as EventSubscriber<IpcEvents>, {
    get: (_target, group: string) =>
        new Proxy({} as Record<string, unknown>, {
            get: (_group, event: string) =>
                (listener: IpcListener): (() => void) => subscribeChannel(`${group}:${event}:events`, listener),
        }),
});
