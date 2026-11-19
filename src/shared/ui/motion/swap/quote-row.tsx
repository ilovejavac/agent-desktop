// beUI registry · registry:components/motion/swap/quote-row.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { Loader2 } from 'lucide-react';
import { useMessages } from '@/lib/i18n.tsx';
import { type SwapMessages, swapMessages } from '@/shared/ui/motion/swap/messages.ts';
import type { Token } from '@/shared/ui/motion/swap/types.ts';
import { formatAmount } from '@/shared/ui/motion/swap/utils.ts';

export function QuoteRow({
    from,
    to,
    rate,
    fee,
    slippage,
    eta,
    quoting,
    labels,
}: {
    from: Token;
    to: Token;
    rate: number;
    fee: number;
    slippage: number;
    eta: string;
    quoting: boolean;
    labels?: Partial<SwapMessages>;
}) {
    const t = useMessages('swap', swapMessages, labels);
    return (
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl border border-border/50 bg-background/40 px-3.5 py-2.5 text-[11px]">
            <span className="text-muted-foreground">{t('rate')}</span>
            <span className="text-right tabular-nums text-foreground">
                {quoting ? (
                    <Loader2 className="ml-auto inline h-3 w-3 animate-spin text-muted-foreground" />
                ) : (
                    <>
                        1 {from.symbol} ≈ {formatAmount(rate)} {to.symbol}
                    </>
                )}
            </span>
            <span className="text-muted-foreground">{t('networkFee')}</span>
            <span className="text-right tabular-nums text-foreground">${fee.toFixed(2)}</span>
            <span className="text-muted-foreground">{t('slippage')}</span>
            <span className="text-right tabular-nums text-foreground">{slippage.toFixed(2)}%</span>
            <span className="text-muted-foreground">{t('eta')}</span>
            <span className="text-right text-foreground">{eta}</span>
        </div>
    );
}
