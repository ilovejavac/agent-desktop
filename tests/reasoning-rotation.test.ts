import { expect, test } from 'bun:test';
import { pickNextReasoningIndex } from '../src/shared/ui/agents/loading-states/reasoning-rotation.ts';

test('random rotation can reach every alternative without repeating the current choice', () => {
    for (let current = 0; current < 6; current++) {
        const choices = Array.from({ length: 5 }, (_, sample) => pickNextReasoningIndex(6, current, () => sample / 5));
        expect(new Set(choices).size).toBe(5);
        expect(choices).not.toContain(current);
    }
});

test('initial random selection includes both ends and handles single choices', () => {
    expect(pickNextReasoningIndex(6, undefined, () => 0)).toBe(0);
    expect(pickNextReasoningIndex(6, undefined, () => 0.999)).toBe(5);
    expect(pickNextReasoningIndex(1, 0)).toBe(0);
});
