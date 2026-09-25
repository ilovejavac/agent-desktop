/**
 * automation 分组的事件契约（主进程 → 渲染层）。
 *
 * 只有类型，没有运行时导出 —— 它就是"事件名 + payload 长什么样"的声明。
 * 文件名决定分组名：automation.events.ts → "automation"。
 *
 * 于是两端都不写字符串，全靠类型推导：
 *   主进程  emit.automation.item({ jobId, index, text })
 *   渲染层  events.automation.item((payload) => { ... })
 *
 * 通道名：`${分组名}:${事件名}:events`（所以是 "automation:item:events"）。
 * 命令的通道是 `:ipc` 结尾，同名也不会撞：命令叫 item 就是 "automation:item:ipc"。
 *
 * 只导出 `Events` 这个名字的类型就够（名字固定是有意的：它就是这套约定的握手名，
 * 而且能在编辑器里靠 `import("...").Events` 直接解析）。
 * 类型本身可以随便起名，用别名导出即可：
 *
 *     type AutomationEvents = { item: {...} };
 *     export type { AutomationEvents as Events };
 *
 * 什么时候用事件、什么时候用命令：
 *   渲染层发起、要等一个结果      → 命令（service/<group>.ipc.ts）
 *   主进程主动、可能多次、流式推送 → 事件（本文件）
 */
import {defineThreadEvents} from '~/electron/thread/contract'
export default defineThreadEvents<{
    /** 一条产出。index 从 0 开始递增 */
    item: { jobId: string; index: number; text: string };
    /** 一个任务全部产出完毕 */
    done: { jobId: string; total: number; elapsedMs: number };
}>()
