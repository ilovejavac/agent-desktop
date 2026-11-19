import { expect, test } from 'bun:test';
import highlight from '../../service/highlight.worker.ts';

test('highlight worker returns a palette-encoded payload for supported languages', async () => {
    const result = await highlight.tokens('echo hi\n', 'bash');
    expect(result).not.toBeNull();
    expect(result!.lines).toHaveLength(2);
    expect(result!.palette.length).toBeGreaterThan(0);

    const runs = result!.lines[0];
    expect(runs.length % 2).toBe(0);
    let length = 0;
    for (let index = 0; index < runs.length; index += 2) {
        length += runs[index];
        expect(runs[index + 1]).toBeGreaterThanOrEqual(0);
        expect(runs[index + 1]).toBeLessThan(result!.palette.length);
    }
    expect(length).toBe('echo hi'.length);
});

test('highlight worker rejects unknown languages and oversized input without throwing', async () => {
    expect(await highlight.tokens('const value = 1;', 'unknown-lang')).toBeNull();
    expect(await highlight.tokens('x'.repeat(40_001), 'bash')).toBeNull();
});

test('highlight worker colors common fenced-code languages and aliases', async () => {
    for (const [language, code] of [
        ['java', 'public class Demo { int value = 1; }'],
        ['ts', 'const value: number = 1;'],
        ['tsx', 'const view = <div>Hello</div>;'],
        ['js', 'const value = 1;'],
        ['py', 'print("hello")'],
        ['sh', 'echo hello'],
        ['html', '<div>Hello</div>'],
        ['css', 'div { color: red; }'],
        ['yaml', 'name: demo'],
        ['sql', 'SELECT * FROM users;'],
    ]) {
        const result = await highlight.tokens(code, language);
        expect(result).not.toBeNull();
        expect(result!.palette.length).toBeGreaterThan(1);
        expect(result!.lines[0].filter((_, index) => index % 2 === 0).reduce((sum, size) => sum + size, 0)).toBe(code.length);
    }
});

test('highlight worker loads bundled languages and their aliases on demand', async () => {
    for (const [language, code] of [
        ['go', 'package main\nfunc main() { println("hello") }'],
        ['golang', 'package main\nvar value = "hello"'],
        ['rust', 'fn main() { let value: i32 = 42; println!("{value}"); }'],
        ['rs', 'fn main() { let value = "hello"; }'],
        [' TS ', 'const value: number = 42;'],
        ['typescriptreact', 'const view: JSX.Element = <div>Hello</div>;'],
        ['c++', 'int main() { return 42; }'],
        ['kotlin', 'val value: String = "hello"'],
        ['toml', '[package]\nname = "demo"'],
        ['dockerfile', 'FROM node:22\nRUN echo hello'],
        ['vue', '<template><div>{{ value }}</div></template>'],
    ]) {
        const result = await highlight.tokens(code, language);
        expect(result, language).not.toBeNull();
        expect(result!.palette.length, language).toBeGreaterThan(1);
        expect(result!.lines.map(line => line.filter((_, i) => i % 2 === 0).reduce((sum, n) => sum + n, 0)))
            .toEqual(code.split('\n').map(line => line.length));
    }
});

test('concurrent first requests for a language retain independent source tokens', async () => {
    const results = await Promise.all(Array.from({ length: 5 }, (_, index) => highlight.tokens(`let value = ${index};`, 'swift')));
    for (const result of results) {
        expect(result).not.toBeNull();
        expect(result!.palette.length).toBeGreaterThan(1);
    }
});
