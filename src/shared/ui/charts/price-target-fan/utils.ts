// beUI registry · registry:components/charts/price-target-fan/utils.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { PriceHistoryPoint } from '@/shared/ui/charts/price-target-fan/types.ts';

/** e.g. "Mon, Jul 15" — the scrub read-out's date. English without a locale. */
export const fmtScrubDate = (date: string, locale?: string) =>
    new Intl.DateTimeFormat(locale ?? 'en-US', {
        timeZone: 'UTC',
        weekday: 'short',
        month: 'short',
        day: 'numeric',
    }).format(new Date(date));

export const UP = 'var(--success)';

export const MID = 'var(--accent)';

export const LOW = 'var(--warning)';

export const W = 520;

export const H = 236;

export const PAD = { l: 36, r: 108, t: 16, b: 28 };

/** A hue as text: on the light page its lightness is capped so 11px numbers reach AA while the chroma stays, in dark it is native (`--ink-l` flips per theme on the root). */
export const ink = (c: string) => `oklch(from ${c} min(l, var(--ink-l, 1)) c h)`;

export const EMPTY_HISTORY: PriceHistoryPoint[] = [];

export const fmtAxisDate = (date: string, locale?: string) =>
    new Intl.DateTimeFormat(locale ?? 'en-US', {
        timeZone: 'UTC',
        month: 'short',
        year: 'numeric',
    }).format(new Date(date));
