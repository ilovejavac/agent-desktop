// beUI registry · registry:components/charts/price-target-fan/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const priceTargetFanMessages = {
    label: 'Price target · 12 months',
    chart: '{label}: mean {mean}, now {current}',
    target: '{key} target',
    targetButton: '{key} target {price}, {analysts} analysts',
    history: 'Price history',
    price: 'Price',
    analysts: 'Analysts',
    vsNow: 'vs now',
    now: 'Now',
    horizon: 'Target',
};

export type PriceTargetFanMessages = typeof priceTargetFanMessages;
