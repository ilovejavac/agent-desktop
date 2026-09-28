/** Editor/test-only registry. Relative imports keep production contract checks real. */
import type {
    IpcModules as ProductionModules, IpcEvents as ProductionEvents,
    MainEvents as ProductionMainEvents, DirectEvents as ProductionDirectEvents,
} from '../../service.generated.ts';
type StreamEvents = import('./fixtures/stream.events.ts').Events;
export type IpcModules = ProductionModules & {
    probe: typeof import('./fixtures/probe.worker.ts').default;
    stream: typeof import('./fixtures/stream.worker.ts').default;
    legacy: typeof import('./fixtures/legacy.main.ts').default;
};
export type IpcEvents = ProductionEvents & { probe: import('./fixtures/probe.events.ts').Events; stream: StreamEvents; legacy: import('./fixtures/legacy.events.ts').Events };
export type DirectEvents = ProductionDirectEvents & { probe: import('./fixtures/probe.events.ts').Events; stream: StreamEvents };
export type MainEvents = ProductionMainEvents & { legacy: import('./fixtures/legacy.events.ts').Events };
export declare const threadGroups: readonly string[];
export declare const directGroups: readonly string[];
