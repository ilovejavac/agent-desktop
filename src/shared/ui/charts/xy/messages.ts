// beUI registry · registry:components/charts/xy/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { useMessages } from '@/lib/i18n.tsx';

/**
 * Strings shared by LineChart, BarChart and Sparkline. English defaults;
 * override per instance through each chart's `labels`, or app-wide with
 * `LocaleProvider` under the `xyChart` namespace.
 */
export const xyChartMessages = {
    noData: 'No data',
    /** Inline value for a missing sample in spoken text. */
    missing: 'no data',
    dataCaption: '{label} data',
    category: 'Category',
    total: 'Total',
    series: 'Series',
    seriesValue: '{name} {value}',
    totalValue: 'Total {value}',
};

export type XYChartMessages = typeof xyChartMessages;

export type XYChartT = ReturnType<typeof useMessages<XYChartMessages>>;
