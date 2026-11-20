import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { threadGroups } from '../service.generated.ts';
import { poolFor, poolIdFor } from '../electron/thread/pools.ts';

const originalDataDirectory = process.env.WALI_JSON_DATA_DIR;
let directory: string;

async function setup() {
    directory = await mkdtemp(join(tmpdir(), 'wali-text-file-'));
    process.env.WALI_JSON_DATA_DIR = directory;
    return (await import('../service/textFile.worker.ts')).default;
}

afterEach(async () => {
    if (originalDataDirectory === undefined) delete process.env.WALI_JSON_DATA_DIR;
    else process.env.WALI_JSON_DATA_DIR = originalDataDirectory;
    if (directory) await rm(directory, { recursive: true, force: true });
});

test('text files have a dedicated, lazy worker pool exposed to the renderer', () => {
    expect(threadGroups).toContain('textFile');
    expect(poolIdFor('textFile')).toBe('textFile');
    expect(poolFor('textFile')).toMatchObject({ lazy: true, minWorkers: 0, maxWorkers: 1 });
});

test('the text worker writes original UTF-8 and returns unique absolute paths', async () => {
    const worker = await setup();
    const text = `  ${'长文本\r\n'.repeat(1000)}  \n`;
    const paths = await Promise.all([worker.write(text), worker.write(text)]);
    expect(paths[0]).not.toBe(paths[1]);
    for (const filename of paths) {
        expect(isAbsolute(filename)).toBe(true);
        expect(dirname(filename)).toBe(join(directory, 'chat-attachments'));
        expect(filename).toEndWith('.txt');
        expect(await readFile(filename, 'utf8')).toBe(text);
        if (process.platform !== 'win32') expect((await stat(filename)).mode & 0o777).toBe(0o600);
    }
});

test('the text worker rejects unwritable destinations and supports retry', async () => {
    const worker = await setup();
    const root = join(directory, 'chat-attachments');
    await expect(worker.write('')).rejects.toThrow('INVALID_TEXT');
    await writeFile(root, 'not a directory');
    await expect(worker.write('pasted text')).rejects.toThrow();
    await rm(root);
    await mkdir(root);
    expect(await readFile(await worker.write('pasted text'), 'utf8')).toBe('pasted text');
});

test('message preparation converts only submissions over 8 KiB and preserves the full text', async () => {
    const { prepareChatPrompt } = await import('../src/features/chat/model/input-attachment.ts');
    const worker = await setup();
    const atLimit = `${'中'.repeat(2730)}  `;
    expect(await prepareChatPrompt(atLimit, () => { throw new Error('Short input must not be saved'); })).toBe(atLimit);

    const overLimit = ` ${atLimit}\n`;
    const prompt = await prepareChatPrompt(overLimit, worker.write);
    expect(isAbsolute(prompt)).toBe(true);
    expect(await readFile(prompt, 'utf8')).toBe(overLimit);
});
