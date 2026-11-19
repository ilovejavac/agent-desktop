import { BrowserWindow } from 'electron';

import { channelOf } from './channel.ts';
import type { MainEvents } from '~/service.generated.ts';

/**
 * 主进程侧的**发布**入口。
 *
 * 事件名和 payload 类型都来自 service/<分组>.events.ts（经生成物聚合），
 * 所以这里一个字符串都不用写：
 *
 *     emit.<main模块>.<事件名>(payload);
 *
 * 业务模块统一从 electron/service.ts 导入 emit，由构建器按 .main.ts/.worker.ts 后缀选择发送器；task 私有流由 job.events 接收。
 *
 * 渲染层对应的是 src/shared/lib/ipc.ts 的 `events.<分组>.<事件名>(listener)`。
 *
 * 通道名带方向后缀：`<分组>:<事件名>:events`。所以命令里叫 `item`、
 * 事件里也叫 `item` 也不冲突（一个是 `<分组>:item:ipc`）。
 *
 * 为什么事件要单独声明、不能像命令那样自动推导：
 * 命令由主进程注册 handler、渲染层调用，注册这一步本身就是清单；
 * 事件是反过来的，主进程任意时刻都能发，没有"注册"这个天然清单，
 * 所以需要一份显式契约（service/<分组>.events.ts）。
 */

/** 内部：真正把消息发给所有窗口 */
function send(channel: string, payload: unknown): void {
    for (const window of BrowserWindow.getAllWindows()) {
        if (window.isDestroyed()) continue;
        window.webContents.send(channel, payload);
    }
}

/** 发布者的类型形状：`(payload) => void` */
export type IpcEmitter<E> = {
    [G in keyof E]: {
        [K in keyof E[G]]: (payload: E[G][K]) => void;
    };
};

export const emit: IpcEmitter<MainEvents> = new Proxy({} as IpcEmitter<MainEvents>, {
    get: (_target, group: string) =>
        new Proxy({} as Record<string, unknown>, {
            get:
                (_group, event: string) =>
                (payload: unknown): void =>
                    send(channelOf(group, event, 'events'), payload),
        }),
});

/**
 * 当前是单窗口应用，所以全播足够。
 * 将来多窗口要定向推送时，需要把 ipcMain 的 `event.sender` 一路传到 service 里
 * （现在 electron/ipc/register.ts 会丢掉 event，因为 handler 签名刻意保持"只有业务参数"）。
 */
export const BROADCAST_TO_ALL_WINDOWS = true;
