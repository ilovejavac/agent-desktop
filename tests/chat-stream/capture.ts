// Manual diagnostic: node --experimental-strip-types tests/chat-stream/capture.ts [prompt]
// Runs the built production chatRuntime worker against its configured model.
import { Worker } from 'node:worker_threads';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ChatEvent } from '../../src/features/chat/model/types.ts';
import type { Events } from '../../service/chat/chatRuntime.events.ts';

const prompt = process.argv[2] ?? '讲一下 worker 机制';
const directory = path.resolve(process.env.CHAT_STREAM_CAPTURE_DIR ?? '.pi/chat-stream-live');
await mkdir(directory, { recursive: true });
const started = performance.now();
const recording: { at: number; event: ChatEvent }[] = [];
const worker = new Worker(path.resolve('dist-electron/thread-worker.mjs'), {
    workerData: { group: 'chatRuntime' },
    env: { ...process.env, WALI_JSON_DATA_DIR: directory },
});
const completion = Promise.withResolvers<void>();
const timer = setTimeout(() => completion.reject(new Error('Live chat timed out after 4 minutes')), 240_000);
worker.on('error', completion.reject);
worker.on('message', (message) => {
    if (message.kind === 'ready') {
        worker.postMessage({ kind: 'call', id: 1, group: 'chatRuntime', method: 'send', args: ['stream-diagnostic', prompt, 'diagnostic-request'] });
    } else if (message.kind === 'result' && message.error) {
        completion.reject(new Error(message.error.message));
    } else if (message.kind === 'event') {
        const payload = message.payload as Events['event'];
        const at = Math.round(performance.now() - started);
        if ('event' in payload) {
            recording.push({ at, event: payload.event });
            if (['turn_start', 'message_end', 'tool_execution_end'].includes(payload.event.type))
                console.log(`${at}ms ${payload.event.type} ${payload.event.message?.role ?? payload.event.toolName ?? ''}`);
        } else {
            if (payload.status !== 'complete') completion.reject(new Error(JSON.stringify(payload)));
            else {
                recording.push({ at, event: { type: 'done' } });
                completion.resolve();
            }
        }
    }
});
try {
    await completion.promise;
} finally {
    clearTimeout(timer);
    await writeFile(path.join(directory, 'events.json'), JSON.stringify({ prompt, paced: true, recording }));
    await worker.terminate();
    console.log(`Saved ${recording.length} events to ${directory}/events.json`);
}
