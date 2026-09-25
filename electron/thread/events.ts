import { parentPort } from 'node:worker_threads';
import type { DirectEvents } from '~/ipc.modules.gen.ts';
import type { IpcEmitter } from '~/electron/ipc/events.ts';
import { directGroups } from '~/ipc.routes.gen.ts';
import { channelOf } from '~/electron/ipc/channel.ts';

/** Worker-side, typed direct events. Broadcast to currently subscribed connections only. */
export const emit: IpcEmitter<DirectEvents> = new Proxy({} as IpcEmitter<DirectEvents>, {
    get: (_target, group: string) => new Proxy({}, {
        get: (_group, event: string) => (payload: unknown) => {
            if (!parentPort || !directGroups.includes(group)) throw new Error('NOT_A_DIRECT_EVENT_GROUP');
            parentPort.postMessage({ kind: 'event', channel: channelOf(group, event, 'events'), payload });
        },
    }),
});
