// beUI registry · registry:components/motion/wallet-card/actions.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { ArrowDownToLine, ArrowUp, CreditCard, Repeat } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { ComponentType } from 'react';
import { SPRING_PRESS } from '@/lib/ease.ts';
import { useMessages } from '@/lib/i18n.tsx';
import { type WalletCardMessages, walletCardMessages } from '@/shared/ui/motion/wallet-card/messages.ts';

type WalletAction = {
    key: string;
    label: string;
    icon: ComponentType<{ className?: string }>;
    onClick?: () => void;
};

/**
 * Row of primary wallet actions rendered icon-over-label, with a spring press.
 */
export function WalletActions({
    onSend,
    onDeposit,
    onSwap,
    onBuy,
    labels,
}: {
    onSend?: () => void;
    onDeposit?: () => void;
    onSwap?: () => void;
    onBuy?: () => void;
    labels?: Partial<WalletCardMessages>;
}) {
    const reduce = useReducedMotion();
    const t = useMessages('walletCard', walletCardMessages, labels);

    const actions: WalletAction[] = [
        { key: 'send', label: t('send'), icon: ArrowUp, onClick: onSend },
        { key: 'deposit', label: t('deposit'), icon: ArrowDownToLine, onClick: onDeposit },
        { key: 'swap', label: t('swap'), icon: Repeat, onClick: onSwap },
        { key: 'buy', label: t('buy'), icon: CreditCard, onClick: onBuy },
    ];

    return (
        <div className="flex items-start justify-between gap-2">
            {actions.map(({ key, label, icon: Icon, onClick }) => (
                <motion.button
                    key={key}
                    type="button"
                    onClick={onClick}
                    whileTap={reduce ? undefined : { scale: 0.94 }}
                    transition={SPRING_PRESS}
                    className="flex flex-1 flex-col items-center gap-2 outline-none">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-foreground">
                        <Icon className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">{label}</span>
                </motion.button>
            ))}
        </div>
    );
}
