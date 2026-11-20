import { Scheduler } from '../../electron/thread/pool.ts';

let pool: Scheduler | undefined;
const initialize = Scheduler.prototype.initialize;
Scheduler.prototype.initialize = function () {
    pool = this;
    return initialize.call(this);
};
process.on('message', (data: { kind?: string; request?: number }) => {
    if (data?.kind === 'fixture-stats' && pool) {
        process.send!({ kind: 'fixture-stats', request: data.request, ...pool.stats(), pid: process.pid });
    }
});
await import('../../electron/thread/pool-entry.ts');
