import { AsyncLocalStorage } from 'node:async_hooks';
export interface Execution { id: number; jobId: string; signal: AbortSignal }
export const executionContext = new AsyncLocalStorage<Execution>();
