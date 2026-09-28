/**
 * automation 演示：普通 task 的两个槽位 + Renderer 应用级订阅与累计。
 *
 * 想搞清"页面切走为什么不丢流"，从 `model/session.ts` 顶部的说明开始读。
 */
export { automationSession, type TrackedJob } from './model/session.ts';
export { useAutomationSlot, useAutomationSource } from './use-automation.ts';
export { AutomationControls } from './ui/automation-controls.tsx';
export { AutomationJobStatus } from './ui/job-status.tsx';
export { AutomationJobResults } from './ui/job-results.tsx';
export type { AutomationSlot, AutomationSnapshot, AutomationStatus, SlotView, StreamItem } from './model/types.ts';
