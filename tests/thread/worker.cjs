const { parentPort, threadId } = require('node:worker_threads');
parentPort.postMessage({ kind: 'ready', tasks: [] });
parentPort.on('message', async ({ id, method, args }) => {
    if (method === 'crash') process.exit(7);
    if (method === 'hang') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
    if (method === 'sync') {
        const end = Date.now() + args[0];
        while (Date.now() < end) {}
    }
    if (method === 'wait') await new Promise((r) => setTimeout(r, args[0]));
    if (method === 'void') setTimeout(() => parentPort.postMessage({ kind: 'event', channel: 'b:tick:events', payload: 1 }), args[0]);
    parentPort.postMessage({ kind: 'result', id, value: method === 'identity' ? threadId : (args[1] ?? method) });
});
