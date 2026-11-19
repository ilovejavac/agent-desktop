// beUI registry · registry:components/charts/composition-chart/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const compositionChartMessages = {
    label: 'Composition over time',
    empty: 'No composition data',
    noData: 'No data',
    inspect: 'Inspect period',
    highlight: 'Highlight {name}',
    missingValue: 'Missing value',
    incomplete: 'No complete data for this period.',
};

export type CompositionChartMessages = typeof compositionChartMessages;
