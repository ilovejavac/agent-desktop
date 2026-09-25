import { expect, test } from 'bun:test';
import { JobRegistry } from '../../electron/thread/job-registry.ts';

test('cancel is shared within module; finish requires owner and registration generation', () => {
    const a = new JobRegistry<string>();
    const b = new JobRegistry<string>();
    const first = a.execute('w1', 'register', 'job') as number;
    expect(() => a.execute('w2', 'register', 'job')).toThrow('JOB_EXISTS');
    expect(b.execute('w2', 'cancel', 'job')).toBe(false);
    expect(a.execute('w2', 'cancel', 'job')).toBe(true);
    expect(a.execute('w1', 'isCancelled', 'job', first)).toBe(true);
    expect(() => a.execute('w2', 'finish', 'job', first)).toThrow('JOB_NOT_OWNED');
    a.execute('w1', 'finish', 'job', first);
    const second = a.execute('w2', 'register', 'job') as number;
    a.execute('w1', 'finish', 'job', first);
    expect(a.execute('w2', 'isCancelled', 'job', second)).toBe(false);
    expect(a.execute('w1', 'isCancelled', 'job', first)).toBe(true);
    a.removeOwner('w1');
    expect(a.execute('w2', 'isCancelled', 'job', second)).toBe(false);
    a.removeOwner('w2');
    expect(a.execute('w1', 'cancel', 'job')).toBe(false);
});
