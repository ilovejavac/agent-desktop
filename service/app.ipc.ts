import process from "node:process";
import { app } from "electron";

import { isDev } from "~/electron/runtime.ts";
import type { AppInfo } from "~/electron/types.ts";

/**
 * 应用信息。
 *
 * export default 的**键就是渲染层的调用名**：`desktop.app.ping()` / `desktop.app.info()`
 * 通道名由文件名 + 键自动拼成（app:ping / app:info），代码里不出现任何字符串。
 *
 * 顶层代码在主进程启动时就会跑，重活放进函数里。
 */
export default {
    ping: (): string => "pong",

    info: (): AppInfo => ({
        name: app.getName(),
        version: app.getVersion(),
        platform: process.platform,
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        dev: isDev,
    }),
};
