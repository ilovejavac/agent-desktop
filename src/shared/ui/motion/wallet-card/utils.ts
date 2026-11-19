// beUI registry · registry:components/motion/wallet-card/utils.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
export function diceBearGlassUrl(seed: string) {
    return `https://api.dicebear.com/9.x/glass/svg?seed=${encodeURIComponent(seed)}`;
}

export function truncateAddress(address: string) {
    return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}
