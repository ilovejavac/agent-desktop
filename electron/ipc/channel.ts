/**
 * 通道命名规则 —— **唯一一份**，被四处共用：
 *   - scripts/electron/ipc-scan.ts   构建期扫描 service/，校验分组名
 *   - electron/ipc/register.ts       注册命令时拼接
 *   - electron/ipc/events.ts         发事件时拼接
 *   - electron/preload.ts            转发前按方向校验
 *
 * 完整形状：`${分组名}:${名字}:${种类}`
 *   ipc      命令：渲染层 invoke → 主进程 handle（要一个结果）
 *   events   事件：主进程 emit → 渲染层 on（可能多次、流式）
 *
 * 例如 `automation:item:ipc` 和 `automation:item:events` 是两条不同的通道。
 *
 * **为什么要带种类后缀**：命令和事件可能同名（比如都叫 item）。
 * 不带后缀时两者会拼成同一个 `automation:item` —— Electron 的
 * `ipcMain.handle` 和 `ipcMain.on` 其实是两个命名空间、技术上能共存，
 * 但人在日志里、在排错时根本分不清方向。带上后缀之后：
 *   - 同名不再有歧义
 *   - preload 能按方向校验（invoke 只接受 `:ipc`，on 只接受 `:events`）
 *
 * 这些是**格式**校验，不是白名单：清单的唯一真相是 service/ 下的文件。
 */

/** 分组名（= service/ 下的文件名去掉 .main.ts / .worker.ts / .events.ts） */
export const MODULE_NAME_PATTERN = /^[a-z][A-Za-z0-9-]*$/;

/** 方法名 / 事件名（= 对象或类型的键） */
export const METHOD_NAME_PATTERN = /^[A-Za-z_$][\w$]*$/;

export const CHANNEL_KINDS = ['ipc', 'events'] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];

/** 命令通道：渲染层 invoke → 主进程 handle */
export const IPC_CHANNEL_PATTERN = /^[a-z][A-Za-z0-9-]*:[A-Za-z_$][\w$]*:ipc$/;

/** 事件通道：主进程 emit → 渲染层 on */
export const EVENT_CHANNEL_PATTERN = /^[a-z][A-Za-z0-9-]*:[A-Za-z_$][\w$]*:events$/;

/** 任意一种（排错/日志用） */
export const CHANNEL_PATTERN = /^[a-z][A-Za-z0-9-]*:[A-Za-z_$][\w$]*:(ipc|events)$/;

export function channelOf(group: string, name: string, kind: ChannelKind): string {
    return `${group}:${name}:${kind}`;
}
