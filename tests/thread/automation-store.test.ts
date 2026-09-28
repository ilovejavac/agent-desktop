import { expect, test } from 'bun:test';
import { AutomationData } from '../../src/features/automation/model/data.ts';

test('stream updates batch per frame, preserve snapshots and do not notify another job or controls', () => {
    const frames: (() => void)[] = [];
    const schedule = (notify: () => void) => { frames.push(notify); };
    const a = new AutomationData(schedule), b = new AutomationData(schedule);
    let updates = 0, unrelated = 0;
    a.count.subscribe(() => updates++);
    b.count.subscribe(() => unrelated++);
    const old = a.block(0).getSnapshot();
    for (let index = 0; index < 100; index++) a.append({ index, text: `A-${index}` });
    expect(updates).toBe(0);
    expect(a.count.getSnapshot()).toBe(100); // receiving never waits for RAF
    expect(old).toEqual([]);
    const block = a.block(0).getSnapshot();
    expect(block).toHaveLength(64);
    expect(a.block(0).getSnapshot()).toBe(block);
    for (const notify of frames.splice(0)) notify();
    expect(updates).toBe(1);
    expect(unrelated).toBe(0);
    a.append({ index: 100, text: 'next block' });
    expect(a.block(0).getSnapshot()).toBe(block);
});

test('unobserved state is immediately readable and snapshot replacement cannot mutate old React values', () => {
    const data = new AutomationData(() => {});
    data.append({ index: 0, text: 'old' });
    const previous = data.block(0).getSnapshot();
    data.replace({ items: [{ index: 0, text: 'snapshot' }, { index: 1, text: 'next' }], elapsedMs: null });
    expect(previous).toEqual([{ index: 0, text: 'old' }]);
    expect(data.block(0).getSnapshot()).toEqual([{ index: 0, text: 'snapshot' }, { index: 1, text: 'next' }]);
    data.append({ index: 2, text: 'increment' });
    expect(data.count.getSnapshot()).toBe(3);
    expect(() => data.append({ index: 4, text: 'gap' })).toThrow('AUTOMATION_GAP');
});
