/**
 * automation 演示：普通 task 的两个槽位 + Renderer 应用级订阅与累计。
 *
 * 想搞清"页面切走为什么不丢流"，从 `model/session.ts` 顶部的说明开始读。
 */
export { AutomationControls } from './ui/automation-controls.tsx';
export { AutomationJobResults } from './ui/job-results.tsx';
export { AutomationJobStatus } from './ui/job-status.tsx';
export { useAutomationSlot } from './use-automation.ts';
export type { AutomationSlot } from './model/types.ts';
