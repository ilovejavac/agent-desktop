import { Scheduler } from '../../electron/thread/pool.ts';

// Fixture-only control diagnostics. Production utility/service entries contain no test probe.
let pool: Scheduler | undefined;
const initialize = Scheduler.prototype.initialize;
Scheduler.prototype.initialize = function () {
    pool = this;
    return initialize.call(this);
};
process.parentPort?.on('message', ({ data }) => {
    if (data?.kind === 'fixture-stats' && pool) {
        process.parentPort!.postMessage({ kind: 'fixture-stats', request: data.request, ...pool.stats() });
    }
});
void import('../../electron/thread/utility.ts');
