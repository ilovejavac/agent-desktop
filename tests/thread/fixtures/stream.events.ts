import { defineThreadEvents } from '~/electron/thread/contract.ts';
export default defineThreadEvents<{ tick: { at: number; index: number }; done: number; failed: string }>();
