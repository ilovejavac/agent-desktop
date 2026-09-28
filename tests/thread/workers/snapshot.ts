import { setTimeout as delay } from 'node:timers/promises';
import { task } from '../../../electron/thread/contract.ts';
import { emit } from '../../../electron/thread/events.ts';

export default {
    run: task.withSnapshot<{ items: string[] }>()(async (signal, snapshots, label: string) => {
        const items: string[] = [];
        snapshots.provide(async () => {
            const captured = snapshots.capture({ items });
            await delay(30); // Later emits must not advance this snapshot's watermark.
            return captured;
        });
        for (let index = 0; index < 60; index++) {
            const text = `${label}-${index}`;
            items.push(text);
            await emit.automation.item({ index, text });
            await delay(2, undefined, { signal });
        }
        return items.length;
    }),
};
