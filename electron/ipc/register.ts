import { ipcMain } from "electron";

import { SLOW_HANDLER_WARN_MS } from "../diagnostics.ts";
import { IPC_CHANNEL_PATTERN, channelOf } from "./channel.ts";
import { modules } from "~/service.generated.ts?main";
import { isTask } from '../thread/contract.ts';

/**
 * 把 service/*.main.ts 扫描出来的所有方法注册成 ipcMain.handle。
 *
 * 通道名 = `${分组}:${方法}:ipc`，与渲染层 src/shared/lib/ipc.ts 的
 * `desktop.<分组>.<方法>()` 一一对应。
 *
 * 协议只有一种：invoke / handle。主进程返回什么，渲染层的 await 就拿到什么；
 * 主进程 throw，渲染层的 Promise 就 reject（不会被吞掉）。
 *
 * 新增命令不需要改这个文件 —— 它只认扫描结果。
 */

/** 宽类型：注册时只关心"有哪些分组和方法"，不关心各自的签名 */
type HandlerTable = Record<string, Record<string, (...args: any[]) => unknown>>;

/**
 * @returns 实际注册成功的通道名，方便 dev 期打日志 / 断言
 * @throws 分组名或方法名不合法、default 不是对象、方法不是函数、通道重复
 */
export function registerIpcModules(): string[] {
    const owner = new Map<string, string>();
    const channels: string[] = [];

    for (const [group, handlers] of Object.entries(modules as HandlerTable)) {
        if (handlers === null || typeof handlers !== "object" || Array.isArray(handlers)) {
            throw new Error(
                `[ipc] service/${group}.main.ts 的 export default 必须是一个对象（当前是 ${Array.isArray(handlers) ? "数组" : typeof handlers}）`,
            );
        }

        for (const [methodName, impl] of Object.entries(handlers)) {
            if (isTask(impl)) throw new Error(`MAIN_TASK_FORBIDDEN: ${group}.${methodName}`);
            if (typeof impl !== "function") {
                throw new Error(
                    `[ipc] ${group}.${methodName} 不是函数（${typeof impl}），只有函数才会被注册为命令`,
                );
            }

            const channel = channelOf(group, methodName, "ipc");
            if (!IPC_CHANNEL_PATTERN.test(channel)) {
                throw new Error(
                    `[ipc] 通道名不合法: "${channel}"\n    分组名=${group}（文件名，小写字母/数字/连字符）\n    方法名=${methodName}（export default 的键，必须是合法标识符）`,
                );
            }

            const duplicate = owner.get(channel);
            if (duplicate) {
                throw new Error(
                    `[ipc] 通道重复: "${channel}"（${duplicate} 与 ${group} 都定义了 ${methodName}）\n    分组名 + 方法名唯一决定通道名，重名无法自动区分。`,
                );
            }

            owner.set(channel, group);
            ipcMain.handle(channel, async (_event, ...args) => {
                const began = performance.now();
                try {
                    return await impl(...args);
                } finally {
                    // 这里量的是"从进到出"，**含异步等待**（一次 3 秒的网络请求也会被点名），
                    // 所以它不等同于"卡了事件循环" —— 那个看 diagnostics.ts 的 monitorMainThread。
                    // 它回答的是另一个问题："这个活该不该挪出主进程"。
                    const elapsed = performance.now() - began;
                    if (elapsed >= SLOW_HANDLER_WARN_MS) {
                        console.warn(
                            `[ipc] ${channel} 耗时 ${elapsed.toFixed(0)}ms（含等待）—— 如果它同时占着事件循环，考虑挪到 utilityProcess`,
                        );
                    }
                }
            });
            channels.push(channel);
        }
    }

    // 这条日志是"这个应用到底暴露了哪些通道"的审计入口 ——
    // 它来自真实注册结果，比手写清单可靠，别删。
    console.log(`[ipc] 已注册 ${channels.length} 个命令通道: ${channels.join(", ") || "（无）"}`);

    return channels;
}
