// beUI registry · registry:components/motion/swap/types.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
export type Chain = {
    id: string;
    name: string;
    tone: string;
    symbol: string;
};

export type Token = {
    id: string;
    symbol: string;
    name: string;
    chainId: string;
    address?: string;
    balance?: number;
    usd?: number;
    trending?: boolean;
    popular?: boolean;
};

export type TokenSide = 'from' | 'to';
