import { poolProcess } from '../../electron/thread/utility.ts';

process.parentPort?.on('message', ({ data }) => {
    if (data?.kind === 'fixture-stats') poolProcess.send(data);
});
poolProcess.on('message', (data: { kind?: string }) => {
    if (data.kind === 'fixture-stats') process.parentPort!.postMessage(data);
});
