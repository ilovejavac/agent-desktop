import { expect, test } from 'bun:test';
import { AutomationData } from '../../src/features/automation/model/data.ts';

test('stream updates batch per frame, stay immediately readable, and never touch another task', () => {
    const frames: (() => void)[] = [];
    const schedule = (notify: () => void) => {
        frames.push(notify);
    };
    const a = new AutomationData(schedule),
        b = new AutomationData(schedule);
    let counts = 0,
        texts = 0,
        unrelated = 0;
    a.count.subscribe(() => counts++);
    a.text.subscribe(() => texts++);
    b.count.subscribe(() => unrelated++);

    for (let index = 0; index < 100; index++) a.append({ index, text: `A-${index}` });

    expect(counts).toBe(0); // 合批：已经变了但还没到帧，先不通知订阅者
    expect(texts).toBe(0);
    expect(a.count.getSnapshot()).toBe(100); // 读的时候永远拿到最新值，不等帧
    expect(a.text.getSnapshot().startsWith('A-0 A-1 ')).toBe(true);
    expect(a.text.getSnapshot().endsWith('A-99 ')).toBe(true);

    for (const notify of frames.splice(0)) notify();
    expect(counts).toBe(1); // 一帧一次，而不是每条一次
    expect(texts).toBe(1);
    expect(unrelated).toBe(0); // 另一个任务的订阅者不受影响
    expect(a.text.getSnapshot()).toBe(a.text.getSnapshot()); // 字符串快照天然稳定
});

test('unobserved state is immediately readable and a gap is rejected instead of guessed', () => {
    const data = new AutomationData(() => {});
    data.append({ index: 0, text: 'first' });
    expect(data.text.getSnapshot()).toBe('first ');
    expect(data.count.getSnapshot()).toBe(1);

    expect(() => data.append({ index: 2, text: 'gap' })).toThrow('AUTOMATION_GAP');
    expect(data.count.getSnapshot()).toBe(1); // 断档的条目没有被当成别的东西记下来

    data.append({ index: 1, text: 'second' });
    expect(data.count.getSnapshot()).toBe(2);
    expect(data.text.getSnapshot()).toBe('first second ');
});
