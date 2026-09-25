import { setTimeout as delay } from 'node:timers/promises';
import { emit, task } from '~/electron/service.ts';

/** App-owned background task. Return/await the complete work; never detach it with void. */
const STEP_DELAY_MS = 30;
// Native delay only sets the demo's pace; emit performs the cancellation check.

export default {
    produce: task(async (_signal: AbortSignal, text: string, count: number): Promise<number> => {
        const total = Math.max(0, Math.floor(count));
        const startedAt = Date.now();
        for (let index = 0; index < total; index++) {
            if (index > 0) await delay(STEP_DELAY_MS);
            await emit.automation.item({ index, text });
        }
        await emit.automation.done({ total, elapsedMs: Date.now() - startedAt });
        return total;
    }),
};
