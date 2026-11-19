import { emit as workerEmit } from './thread/events.ts';
import type { ServiceEmitter } from './service.ts';

export { task } from './thread/contract.ts';

/** Runtime enforces workerData.group, including task-private context. */
export const emit = workerEmit as ServiceEmitter;
