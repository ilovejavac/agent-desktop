import path from "node:path";
import type { Plugin } from "esbuild";

import { ipcWatchDirs, renderIpcModulesFile, renderRoutes, renderWorkers, scanIpc, writeIpcModulesFile } from "./ipc-scan.ts";
import { IPC_MODULES_GEN, ROOT } from "./paths.ts";

/**
 * 让 service/**\/*.ipc.ts 的自动扫描在 esbuild 里生效（主进程/preload 都是 esbuild 打的）。
 *
 * 做两件事：
 *   1. onStart —— 把扫描结果写进 service/ipc.modules.gen.ts，给 tsc / 编辑器 / vite 用
 *   2. onLoad  —— 拦截这个文件的加载，用**当场重新扫描**的内容替换（比磁盘上的新），
 *                 并声明 watchDirs，于是新增 .ipc.ts 也会触发重建，
 *                 dev 下 dev.ts 收到重建就重启 electron —— 这就是"自动扫描"的闭环
 *
 * 注意 esbuild 不支持 import.meta.glob，所以这里用插件代替。
 */
export function ipcModulesPlugin(): Plugin {
    return {
        name: "wali-ipc-modules",
        setup(build) {
            build.initialOptions.metafile = true;
            build.onEnd(result => {
                const contract = path.join(ROOT, 'electron/thread/contract.ts');
                for (const [output, metadata] of Object.entries(result.metafile?.outputs ?? {})) {
                    if (!/(^|[\\/])(main|preload)\.cjs$/.test(output)) continue;
                    if (Object.keys(metadata.inputs).some(input => path.resolve(ROOT, input) === contract)) {
                        return { errors: [{ text: `thread contract must not enter main/preload: ${output}; remove the transitive runtime import` }] };
                    }
                }
            });
            build.onStart(() => {
                writeIpcModulesFile();
            });

            build.onLoad({ filter: /ipc\.(modules|routes|workers)\.gen\.ts$/ }, (args) => {
                const scanned = scanIpc();
                return {
                    contents: args.path.endsWith('routes.gen.ts') ? renderRoutes(scanned) :
                        args.path.endsWith('workers.gen.ts') ? renderWorkers(scanned) : renderIpcModulesFile(scanned),
                    loader: 'ts', resolveDir: path.dirname(IPC_MODULES_GEN),
                    watchDirs: ipcWatchDirs(),
                    watchFiles: [...scanned.modules, ...scanned.events].map(m => m.file),
                };
            });
        },
    };
}
