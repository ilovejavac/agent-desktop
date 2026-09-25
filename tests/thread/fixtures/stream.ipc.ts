import { thread } from '~/electron/thread/contract.ts';
import { emit } from '~/electron/thread/events.ts';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
let completed = 0;
export default thread({
    start(count: number, interval: number) {
        // Intentionally detached; business catches failures and owns status recovery.
        void (async () => {
            for (let index = 0; index < count; index++) {
                await sleep(interval);
                emit.stream.tick({ at: Date.now(), index });
            }
            completed++;
            emit.stream.done(count);
        })().catch(error => emit.stream.failed(String(error)));
        return 'started';
    },
    status() { return completed; },
});
