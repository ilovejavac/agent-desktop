import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { renderServiceFile, scanIpc } from '../../scripts/electron/ipc-scan.ts';

function fixture(files: Record<string, string>, check: (dir: string) => void) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-scan-'));
    try {
        for (const [name, source] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), source);
        check(dir);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
test('file suffix selects main or worker without wrappers; Events inherit module ownership', () => {
    fixture(
        {
            'heavy.worker.ts': 'export default { run() {} };',
            'heavy.events.ts': 'export type Events = { tick: number };',
            'native.main.ts': 'export default { ping() {} };',
            'native.events.ts': 'export type Events = { tick: number };',
        },
        (dir) => {
            const scanned = scanIpc(dir);
            expect(scanned.modules.map((m) => m.mode)).toEqual(['thread', 'main']);
            expect(scanned.events.map((m) => m.mode)).toEqual(['thread', 'main']);
            const registry = renderServiceFile(scanned, '?main');
            expect(registry).not.toMatch(/import m\d+ from .*heavy/);
            expect(registry).toContain('"native": m');
            expect(registry).toMatch(/native\.events\.ts"\)\.Events/);
            expect(renderServiceFile(scanned, '?worker')).not.toMatch(/\(\) => import\(.*native\.main/);
            expect(renderServiceFile(scanned)).not.toMatch(/import m\d+ from|\(\) => import\(/);
            expect(renderServiceFile(scanned)).toContain('["heavy"]');
        },
    );
});
test('same module cannot claim both transports or keep an obsolete .ipc.ts file', () => {
    fixture({ 'a.main.ts': 'export default {};', 'a.worker.ts': 'export default {};' }, (dir) => expect(() => scanIpc(dir)).toThrow('a'));
    fixture({ 'old.ipc.ts': 'export default {};' }, (dir) => expect(() => scanIpc(dir)).toThrow('old.ipc.ts'));
});
test('exported type aliases and interfaces remain valid event contracts', () => {
    fixture(
        {
            'worker.worker.ts': 'export default { run() {} };',
            'worker.events.ts': 'type Payload = { tick: number }; export type { Payload as Events };',
        },
        (dir) => expect(renderServiceFile(scanIpc(dir))).toMatch(/worker\.events\.ts"\)\.Events/),
    );
    fixture(
        {
            'worker.worker.ts': 'export default { run() {} };',
            'worker.events.ts': 'export interface Events { tick: number }',
        },
        (dir) => expect(renderServiceFile(scanIpc(dir))).toMatch(/worker\.events\.ts"\)\.Events/),
    );
});
test('event contracts require an exported Events type, not a runtime marker', () => {
    fixture(
        {
            'worker.worker.ts': 'export default { run() {} };',
            'worker.events.ts': `import { defineThreadEvents } from '~/electron/thread/contract'; export default defineThreadEvents<{ tick: number }>();`,
        },
        (dir) => expect(() => scanIpc(dir)).toThrow('export type Events'),
    );
});
test('indirect main marker fails closed', () => {
    fixture({ 'hidden.worker.ts': `import { main } from '~/electron/thread/contract.ts'; export default main({run() {}});` }, (dir) =>
        expect(() => scanIpc(dir)).toThrow('main('),
    );
});
test('native main task is rejected by the real generated TypeScript constraint', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wali-main-type-'));
    try {
        const business = path.join(dir, 'bad.main.ts');
        fs.writeFileSync(
            business,
            `import { task } from ${JSON.stringify(path.resolve('electron/thread/contract.ts'))};\nexport default { run: task(async () => 1) };`,
        );
        const scanned = scanIpc(dir);
        scanned.modules[0].specifier = business;
        const generated = path.join(dir, 'service.generated.ts');
        fs.writeFileSync(generated, renderServiceFile(scanned));
        const program = ts.createProgram([generated], {
            strict: true,
            noEmit: true,
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ESNext,
            moduleResolution: ts.ModuleResolutionKind.Bundler,
            allowImportingTsExtensions: true,
            skipLibCheck: true,
            baseUrl: path.resolve('.'),
            paths: { '~/*': [path.resolve('*')] },
        });
        expect(ts.getPreEmitDiagnostics(program).some((d) => d.code === 2344 && d.file?.fileName === generated)).toBe(true);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
test('orphan event contracts fail instead of selecting their own transport', () => {
    fixture({ 'orphan.events.ts': 'export type Events = { tick: number };' }, (dir) => expect(() => scanIpc(dir)).toThrow('orphan'));
});
