// beUI registry · registry:components/charts/returns-calendar/utils.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ReturnsCalendarCell } from '@/shared/ui/charts/returns-calendar/types.ts';

export const UP = 'var(--success)';

export const DOWN = 'var(--destructive)';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const COLS = MONTHS.map((name, m) => ({ name, initial: name[0], m }));

/** Month names and column initials; without a locale they stay English so server and client match. */
export const monthColumns = (locale?: string) => {
    if (!locale) return { months: MONTHS, cols: COLS };
    const short = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'short' });
    const narrow = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'narrow' });
    const dates = MONTHS.map((_, m) => new Date(Date.UTC(2000, m, 1)));
    return {
        months: dates.map((date) => short.format(date)),
        cols: dates.map((date, m) => ({ name: short.format(date), initial: narrow.format(date), m })),
    };
};

/** The compounded column, addressed like a thirteenth month. */
export const YEAR = 12;

/** Compounded return of a run of percentages, in percent. */
export const compound = (run: number[]) => (run.reduce((acc, r) => acc * (1 + r / 100), 1) - 1) * 100;

export const signed = (v: number, dp: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(dp)}`;

/** A hue as text: on the light page its lightness is capped so 11px numbers reach AA while the chroma stays, in dark it is native (`--ink-l` flips per theme on the root). */
export const ink = (c: string) => `oklch(from ${c} min(l, var(--ink-l, 1)) c h)`;

/** magnitude → strength of the one up or down hue, never a second color */
export const tint = (v: number, range: number, on: boolean) =>
    `color-mix(in srgb, ${v >= 0 ? UP : DOWN} ${Math.round(Math.min(Math.abs(v) / range, 1) * 55 + (on ? 24 : 8))}%, transparent)`;

export const same = (a: ReturnsCalendarCell | null, y: number, m: number) => a?.y === y && a?.m === m;

export const RING = 'inset 0 0 0 1.5px var(--foreground)';
