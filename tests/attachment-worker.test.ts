import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { threadGroups } from '../service.generated.ts';
import { poolFor, poolIdFor } from '../electron/thread/pools.ts';

const originalDataDirectory = process.env.WALI_JSON_DATA_DIR;
let directory: string;

async function setup() {
    directory = await mkdtemp(join(tmpdir(), 'wali-attachment-'));
    process.env.WALI_JSON_DATA_DIR = directory;
    return (await import('../service/attachment.worker.ts')).default;
}

afterEach(async () => {
    if (originalDataDirectory === undefined) delete process.env.WALI_JSON_DATA_DIR;
    else process.env.WALI_JSON_DATA_DIR = originalDataDirectory;
    if (directory) await rm(directory, { recursive: true, force: true });
});

test('attachments share the lazy text-file worker pool', () => {
    expect(threadGroups).toContain('attachment');
    expect(poolIdFor('attachment')).toBe('textFile');
    expect(poolFor('textFile')).toMatchObject({ lazy: true, minWorkers: 0, maxWorkers: 1 });
});

test('the attachment worker stores clipboard bytes in chat-attachments and returns an absolute path', async () => {
    const worker = await setup();
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const path = await worker.save({ name: 'screenshot.png', mime: 'image/png', bytes });
    expect(isAbsolute(path)).toBe(true);
    expect(dirname(path)).toBe(join(directory, 'chat-attachments'));
    expect(path).toEndWith('.png');
    expect(new Uint8Array(await readFile(path))).toEqual(bytes);
});

test('the attachment worker rejects empty payloads', async () => {
    const worker = await setup();
    await expect(worker.save({ name: 'empty.png', mime: 'image/png', bytes: new Uint8Array() })).rejects.toThrow('INVALID_ATTACHMENT');
    await expect(worker.save({ name: '', mime: 'image/png', bytes: new Uint8Array([1]) })).rejects.toThrow('INVALID_ATTACHMENT');
});
