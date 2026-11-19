/** Uniformly choose any slot except the previous one, without retry loops. */
export function pickNextReasoningIndex(count: number, previous?: number, random = Math.random): number {
    if (count < 2) return 0;
    if (previous === undefined || previous < 0 || previous >= count) return Math.floor(random() * count);
    const choice = Math.floor(random() * (count - 1));
    return choice >= previous ? choice + 1 : choice;
}
