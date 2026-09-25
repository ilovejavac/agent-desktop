import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanIpc, renderIpcModulesFile } from '../../scripts/electron/ipc-scan.ts';

test('extensionless contract imports and local aliases retain the thread route', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-scan-'));
    try {
        fs.writeFileSync(path.join(dir, 'heavy.ipc.ts'), `import { thread as background } from '~/electron/thread/contract'; export default background({run() {}});`);
        fs.writeFileSync(path.join(dir, 'heavy.events.ts'), `import { defineThreadEvents as events } from '~/electron/thread/contract'; export default events<{tick: number}>();`);
        const scanned = scanIpc(dir);
        expect(scanned.modules[0].mode).toBe('thread');
        expect(scanned.events[0].mode).toBe('direct');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('unsupported marker shape fails closed rather than executing on main', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-scan-'));
    try {
        fs.writeFileSync(path.join(dir, 'hidden.ipc.ts'), `import { thread } from '~/electron/thread/contract.ts'; const handlers = thread({run() {}}); export default handlers;`);
        expect(() => scanIpc(dir)).toThrow('export default thread');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('thread groups are type-only in main registry; legacy groups unchanged', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-scan-'));
    try {
        fs.writeFileSync(path.join(dir, 'heavy.ipc.ts'), `import { thread } from '~/electron/thread/contract.ts'; export default thread({ run(n: number) { return n } });`);
        fs.writeFileSync(path.join(dir, 'old.ipc.ts'), 'export default { ping() { return true } };');
        fs.writeFileSync(path.join(dir, 'heavy.events.ts'), `import { defineThreadEvents } from '~/electron/thread/contract.ts'; export default defineThreadEvents<{ tick: number }>();`);
        const scanned = scanIpc(dir);
        expect(scanned.modules.find(m => m.moduleName === 'heavy')?.mode).toBe('thread');
        expect(scanned.events[0]?.mode).toBe('direct');
        const text = renderIpcModulesFile(scanned);
        expect(text).not.toMatch(/import m\d+ from .*heavy/);
        expect(text).toContain('typeof import(');
        expect(text).toContain('"old": m');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
