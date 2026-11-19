// beUI registry · registry:components/charts/sankey-chart/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const sankeyChartMessages = {
    label: 'Sankey chart',
    tableCaption: '{label} data',
    flow: 'Flow',
    value: 'Value',
    shareOfSource: 'Share of source',
    flowRow: '{source} to {target}',
    nodes: '{label} nodes',
    nodeFlows: 'in {in}, out {out}',
    tooltipFlows: 'In {in} · Out {out}',
    from: 'From',
    to: 'To',
    more: '{count} more',
    linkShare: '{share} of {source}',
    noFlows: 'No flows to show',
    empty: 'No sankey data',
};

export type SankeyChartMessages = typeof sankeyChartMessages;
