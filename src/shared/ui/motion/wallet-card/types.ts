// beUI registry · registry:components/motion/wallet-card/types.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
import type { ReactNode } from 'react';

export type WalletAccount = {
    id: string;
    name: string;
    address: string;
    avatar?: ReactNode;
};

export interface WalletCardProps {
    accounts: WalletAccount[];
    accountId?: string;
    defaultAccountId?: string;
    onAccountChange?: (id: string) => void;
    balance: number;
    balancePrefix?: string;
    /** Initial balance change shown in the pill before any live change. */
    defaultChange?: number;
    /** Start with the balance hidden behind dots. */
    defaultBalanceHidden?: boolean;
    onSend?: () => void;
    onDeposit?: () => void;
    onSwap?: () => void;
    onBuy?: () => void;
    searchPlaceholder?: string;
    /** Recent searches shown in the expanded search panel. */
    searchRecent?: string[];
    onSearchChange?: (value: string) => void;
    onSearchSubmit?: (value: string) => void;
    /** Show an unread pulse on the notifications bell. */
    hasNotifications?: boolean;
    onNotifications?: () => void;
    className?: string;
}
