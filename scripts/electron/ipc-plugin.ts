import path from 'node:path';
import type { Plugin, PluginBuild } from 'esbuild';
import { ipcWatchDirs, renderServiceFile, scanIpc, writeServiceFile } from './ipc-scan.ts';
import { ROOT, SERVICE_GENERATED } from './paths.ts';

export function registerServiceResolver(build: PluginBuild, root = ROOT): void {
    build.onResolve({ filter: /(?:^~\/electron\/service(?:\.ts)?$|[\\/]electron[\\/]service\.ts$)/ }, (args) => {
        const mode = args.importer.endsWith('.main.ts') ? 'main' : args.importer.endsWith('.worker.ts') ? 'worker' : null;
        if (!mode)
            return {
                errors: [{ text: `shared emit must be imported directly from a .main.ts or .worker.ts business module: ${args.importer}` }],
            };
        return { path: path.join(root, `electron/service-${mode}.ts`) };
    });
}

/** One generated file; esbuild's query suffix keeps main/worker implementations separate. */
export function ipcModulesPlugin(): Plugin {
    return {
        name: 'wali-ipc-modules',
        setup(build) {
            registerServiceResolver(build);
            build.initialOptions.metafile = true;
            build.onStart(() => {
                writeServiceFile();
            });
            build.onLoad({ filter: /service\.generated\.ts$/ }, (args) => {
                const scanned = scanIpc();
                return {
                    contents: renderServiceFile(scanned, args.suffix),
                    loader: 'ts',
                    resolveDir: path.dirname(SERVICE_GENERATED),
                    watchDirs: ipcWatchDirs(),
                    watchFiles: [...scanned.modules, ...scanned.events].map((m) => m.file),
                };
            });
            build.onEnd((result) => {
                const modules = scanIpc().modules;
                const workers = new Set(modules.filter((m) => m.mode === 'thread').map((m) => m.file));
                const native = new Set(modules.filter((m) => m.mode === 'main').map((m) => m.file));
                for (const [output, metadata] of Object.entries(result.metafile?.outputs ?? {})) {
                    const inputs = Object.keys(metadata.inputs).map((input) => path.resolve(ROOT, input));
                    if (/(^|[\\/])(main|preload|thread-utility)\.cjs$/.test(output) && inputs.some((input) => workers.has(input))) {
                        return {
                            errors: [
                                {
                                    text: `worker business implementation must not enter main/preload/utility: ${output}; remove the transitive runtime import`,
                                },
                            ],
                        };
                    }
                    if (/(^|[\\/])thread-worker\.(?:cjs|mjs)$/.test(output) && inputs.some((input) => native.has(input))) {
                        return { errors: [{ text: `main business implementation must not enter worker: ${output}` }] };
                    }
                }
            });
        },
    };
}
