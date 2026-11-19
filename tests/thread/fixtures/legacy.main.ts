import { emit } from '~/electron/service.ts';
import type { Events } from './legacy.events.ts';
// Test-only group: the fixture scanner registers it, not the production registry.
// Explicit adapter keeps this fixture readable in either editor project context.
// Generated main.legacy typing is checked separately in tests/thread/types.ts.
const fixtureEmit = emit as typeof emit & { legacy: { [K in keyof Events]: (payload: Events[K]) => Promise<void> } };
async function produce(jobId: string, text: string, count: number) {
    for (let index = 0; index < count; index++) {
        if (index) await new Promise((r) => setTimeout(r, 30));
        fixtureEmit.legacy.item({ jobId, index, text });
    }
    fixtureEmit.legacy.done({ jobId, total: count });
}
export default {
    produce(jobId: string, text: string, count: number): string {
        void produce(jobId, text, count).catch((error) => console.error(error));
        return jobId;
    },
};
