import type { IpcEvents } from '~/service.generated.ts';

export { task } from './thread/contract.ts';

/** Business import. The build resolves this module to main/worker transport by file suffix. */
export type ServiceEmitter = {
    [G in keyof IpcEvents]: { [K in keyof IpcEvents[G]]: (payload: IpcEvents[G][K]) => Promise<void> };
};
export declare const emit: ServiceEmitter;
