import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 构建期用到的路径。
 *
 * 单独一个模块是因为 shared.ts 会引入 ipc 扫描插件，而插件的扫描逻辑又要知道
 * ROOT / SERVICE_DIR —— 如果这些常量留在 shared.ts 里就形成
 * `shared → ipc-plugin → ipc-scan → shared` 的循环 import，
 * 运行时会因 TDZ 报 `Cannot access 'ROOT' before initialization`。
 *
 * 这个文件不 import 项目内任何东西，可以安全地被任意一方引入。
 */

/** 项目根目录（scripts/electron/*.ts → 上两级） */
export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** esbuild 产物目录：主进程 main.cjs + preload.cjs（打包时一并塞进 asar） */
export const ELECTRON_OUT_DIR = path.join(ROOT, 'dist-electron');

/** 渲染层构建产物目录（vite build 的输出） */
export const RENDERER_OUT_DIR = path.join(ROOT, 'dist');

/** IPC 服务实现所在目录（自动扫描的目标） */
export const SERVICE_DIR = path.join(ROOT, 'service');

/**
 * IPC 扫描的生成物。
 *
 * 故意放在项目根目录（和 package.json 同级）而不是 service/ 里：
 * service/ 是**纯输入目录**，只放你写的东西，不放任何生成物。
 * 同时也避免了扫描目录里出现非输入文件带来的混乱。
 */
export const SERVICE_GENERATED = path.join(ROOT, 'service.generated.ts');
