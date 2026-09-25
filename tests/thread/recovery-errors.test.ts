import { expect, test } from 'bun:test';

test('malformed saved job id becomes a typed rejection, not a synchronous hook crash', async () => {
    (globalThis as any).window = { waliIpc: undefined };
    const { recoverJob } = await import('../../src/shared/lib/ipc.ts');
    await expect(recoverJob('wali-job/%/generation/id')).rejects.toMatchObject({ code: 'INVALID_JOB_ID' });
    delete (globalThis as any).window;
});
