import { setTimeout } from 'node:timers/promises';
import { task } from '~/electron/thread/contract.ts';
import { emit } from '~/electron/thread/events.ts';

export default {
    run: task(async (signal) => {
        try {
            await emit.automation.item({ index: 0, text: 'started' });
            await setTimeout(10_000, undefined, { signal });
        } finally {
            await setTimeout(5);
            throw new Error('CLEANUP_FAILED');
        }
    }),
};
