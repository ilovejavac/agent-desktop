// beUI registry · registry:components/motion/swap/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const swapMessages = {
    title: 'Swap',
    settings: 'Settings',
    reverse: 'Reverse direction',
    enterAmount: 'Enter an amount',
    insufficient: 'Insufficient {symbol}',
    swapAndSend: 'Swap + Send to {address}',
    swapTokens: 'Swap {from} → {to}',
    sendToOther: 'Send to different address',
    sendTo: 'To: {address}',
    addressPlaceholder: '0x... or name.eth',
    clearAddress: 'Clear address',
    close: 'Close',
    selectFromToken: 'Select from token',
    selectToToken: 'Select to token',
    searchPlaceholder: 'Search name or paste address',
    allChains: 'All',
    popular: 'Most popular',
    results: 'Results',
    trending: 'Trending',
    tokens: 'Tokens',
    empty: 'No tokens found',
    youPay: 'You pay',
    youGet: 'You get',
    rate: 'Rate',
    networkFee: 'Network fee',
    slippage: 'Slippage',
    eta: 'ETA',
    max: 'Max',
};

export type SwapMessages = typeof swapMessages;
