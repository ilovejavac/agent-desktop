// beUI registry · registry:components/motion/wallet-card/index.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { Bell, Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { ActionSwapText } from '@/shared/ui/motion/action-swap.tsx';
import { Button } from '@/shared/ui/motion/button/index.tsx';
import { useMessages } from '@/lib/i18n.tsx';
import { cn } from '@/lib/utils.ts';
import { AccountSwitcher } from '@/shared/ui/motion/wallet-card/account-switcher.tsx';
import { WalletActions } from '@/shared/ui/motion/wallet-card/actions.tsx';
import { BalanceDelta } from '@/shared/ui/motion/wallet-card/balance-delta.tsx';
import { type WalletCardMessages, walletCardMessages } from '@/shared/ui/motion/wallet-card/messages.ts';
import { SearchBar } from '@/shared/ui/motion/wallet-card/search-bar.tsx';
import type { WalletCardProps as WalletCardBaseProps } from '@/shared/ui/motion/wallet-card/types.ts';

export { type WalletCardMessages, walletCardMessages } from '@/shared/ui/motion/wallet-card/messages.ts';
export type { WalletAccount } from '@/shared/ui/motion/wallet-card/types.ts';

export interface WalletCardProps extends WalletCardBaseProps {
    /** Override any built-in string. */
    labels?: Partial<WalletCardMessages>;
}

/**
 * Composed wallet overview card: an account switcher whose trigger morphs open
 * into a full-width panel, a search icon that morphs into a search bar, a
 * rolling balance with a transient change indicator, and Send / Deposit
 * actions. Actions and search are plain callbacks — the resulting flow is left
 * to the consumer.
 */
export function WalletCard({
    accounts,
    accountId,
    defaultAccountId,
    onAccountChange,
    balance,
    balancePrefix = '$',
    defaultChange,
    defaultBalanceHidden = false,
    onSend,
    onDeposit,
    onSwap,
    onBuy,
    searchPlaceholder,
    searchRecent,
    onSearchChange,
    onSearchSubmit,
    hasNotifications = false,
    onNotifications,
    labels,
    className,
}: WalletCardProps) {
    const t = useMessages('walletCard', walletCardMessages, labels);
    const accountControlled = accountId !== undefined;
    const [internalAccountId, setInternalAccountId] = useState(defaultAccountId ?? accounts[0]?.id);
    const [balanceHidden, setBalanceHidden] = useState(defaultBalanceHidden);

    const shownBalance = `${balancePrefix}${balance.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
    const maskedBalance = '*'.repeat(7);
    const activeAccountId = accountControlled ? accountId : internalAccountId;
    const activeAccount = accounts.find((a) => a.id === activeAccountId) ?? accounts[0];

    const handleAccountChange = (id: string) => {
        if (!accountControlled) setInternalAccountId(id);
        onAccountChange?.(id);
    };

    return (
        <div className={cn('relative w-full max-w-xs overflow-hidden rounded-4xl border border-border p-6', className)}>
            {/* relative anchor so the switcher + search panels span the whole row */}
            <div className="relative flex items-center justify-between gap-2">
                <AccountSwitcher accounts={accounts} activeAccount={activeAccount} onSelect={handleAccountChange} labels={labels} />

                <div className="flex shrink-0 items-center gap-1">
                    <SearchBar
                        placeholder={searchPlaceholder}
                        recent={searchRecent}
                        onChange={onSearchChange}
                        onSubmit={onSearchSubmit}
                        labels={labels}
                    />
                    <Button variant="ghost" size="icon" onClick={onNotifications} aria-label={t('notifications')} className="relative">
                        <Bell className="h-4 w-4" />
                        {hasNotifications ? (
                            <span className="absolute top-1.5 right-1.5 flex h-2 w-2">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
                                <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
                            </span>
                        ) : null}
                    </Button>
                </div>
            </div>

            <div className="mt-8 flex flex-col items-center text-center">
                <div className="flex items-center gap-1.5">
                    <p className="text-xs text-muted-foreground">{t('balance')}</p>
                    <button
                        type="button"
                        onClick={() => setBalanceHidden((h) => !h)}
                        aria-label={t(balanceHidden ? 'showBalance' : 'hideBalance')}
                        aria-pressed={balanceHidden}
                        className="text-muted-foreground outline-none transition-colors hover:text-foreground">
                        {balanceHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                </div>
                {/* One ActionSwapText swaps the number and the asterisk mask with a
            per-letter cascade — same baseline, no overlap or layout shift. */}
                <ActionSwapText
                    value={balanceHidden ? 'hidden' : shownBalance}
                    animation="cascade"
                    className="text-3xl font-semibold text-foreground">
                    {balanceHidden ? maskedBalance : shownBalance}
                </ActionSwapText>
                {balanceHidden ? (
                    <div className="mt-2 flex h-7 items-center justify-center">
                        <span className="translate-y-[3px] text-sm font-semibold text-muted-foreground leading-none tracking-[0.3em]">
                            *****
                        </span>
                    </div>
                ) : (
                    <BalanceDelta balance={balance} initialChange={defaultChange} prefix={balancePrefix} />
                )}
            </div>

            <div className="mt-8">
                <WalletActions onSend={onSend} onDeposit={onDeposit} onSwap={onSwap} onBuy={onBuy} labels={labels} />
            </div>
        </div>
    );
}
