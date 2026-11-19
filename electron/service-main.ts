import { emit as nativeEmit } from './ipc/events.ts';
import { directGroups } from '~/service.generated.ts';
import type { ServiceEmitter } from './service.ts';

export { task } from './thread/contract.ts';

/** Same awaitable emit API as workers; never send worker events through main. */
export const emit: ServiceEmitter = new Proxy({} as ServiceEmitter, {
    get: (_target, group: string) => {
        if (directGroups.includes(group)) throw new Error(`EVENT_WRONG_MODULE: ${group}`);
        return new Proxy(
            {},
            {
                get: (_group, event: string) => async (payload: unknown) => {
                    const publisher = (nativeEmit as Record<string, Record<string, (value: unknown) => void>>)[group];
                    publisher[event](payload);
                },
            },
        );
    },
});
