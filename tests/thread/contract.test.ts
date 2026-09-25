import { expect, test } from 'bun:test';
import * as contract from '../../electron/thread/contract.ts';

test('task retains the complete work function and is explicitly marked', async () => {
    const run = contract.task(async (signal, input: string) => {
        signal.throwIfAborted();
        return input.length;
    });
    expect(contract.isTask(run)).toBe(true);
    expect(contract.isTask(async () => 1)).toBe(false);
    expect(await run(new AbortController().signal, 'abc')).toBe(3);
});

test('task marks only its wrapper, not a shared or frozen business function', async () => {
    const work = async (_signal: AbortSignal, input: string) => input;
    contract.task(work);
    expect(contract.isTask(work)).toBe(false);
    const run = contract.task(Object.freeze(work));
    expect(await run(new AbortController().signal, 'value')).toBe('value');
});

test('task marker remains detectable for native registration guard after type erasure', () => {
    expect(contract.isTask({ info: () => 42 })).toBe(false);
    expect(contract.isTask(contract.task(async () => 1) as unknown)).toBe(true);
});
