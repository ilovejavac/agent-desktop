// beUI registry · registry:components/charts/volume-profile/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
export const volumeProfileMessages = {
    label: 'Volume profile',
    unit: 'units',
    empty: 'No volume data',
    inspect: '{label}: inspect price level',
    caption: '{label} data',
    priceRange: 'Price range',
    volume: 'Volume ({unit})',
    share: 'Share',
    level: 'Level',
    range: '{low} to {high}',
    amount: '{volume} {unit}',
    shareOfTotal: '{share} of total volume',
    poc: 'Point of control',
    pocBadge: 'POC',
    inside: 'Inside value area',
    outside: 'Outside value area',
    totalVolume: 'Total volume',
    valueArea: 'Value area · {target}% target',
    shareOfVolume: '{share} of volume',
};
export type VolumeProfileMessages = typeof volumeProfileMessages;
