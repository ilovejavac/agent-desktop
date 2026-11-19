import path from 'node:path';
import process from 'node:process';
import { app } from 'electron';

const JSON_DATA_DIRECTORY = 'json';

/** main 启动时确定目录；utility 进程和 worker 线程继承同一个环境变量。 */
export function configureJsonStorePath(): string {
    const directory = path.join(app.getPath('userData'), JSON_DATA_DIRECTORY);
    process.env.WALI_JSON_DATA_DIR = directory;
    return directory;
}
