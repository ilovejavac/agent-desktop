/** Editor/test-only registry. Runtime and generated-contract tests still use the real scanner.
 * Direct relative import deliberately avoids the test tsconfig's ~/ipc.modules.gen.ts override.
 */
import type {
    IpcModules as ProductionModules, IpcEvents as ProductionEvents,
    MainEvents as ProductionMainEvents, DirectEvents as ProductionDirectEvents,
} from '../../ipc.modules.gen.ts';
import type { DirectPayloads } from '../../electron/thread/contract.ts';

type StreamEvents = DirectPayloads<typeof import('./fixtures/stream.events.ts').default>;
export type IpcModules = ProductionModules & {
    probe: typeof import('./fixtures/probe.ipc.ts').default;
    stream: typeof import('./fixtures/stream.ipc.ts').default;
    legacy: typeof import('./fixtures/legacy.ipc.ts').default;
};
export type IpcEvents = ProductionEvents & { stream: StreamEvents; legacy: import('./fixtures/legacy.events.ts').Events };
export type DirectEvents = ProductionDirectEvents & { stream: StreamEvents };
export type MainEvents = ProductionMainEvents & { legacy: import('./fixtures/legacy.events.ts').Events };
export declare const modules: typeof import('../../ipc.modules.gen.ts').modules;
