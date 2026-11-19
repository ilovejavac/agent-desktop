// beUI registry · registry:components/motion/wallet-card/copy-button.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ActionSwapIcon } from '@/shared/ui/motion/action-swap.tsx';
import { useMessages } from '@/lib/i18n.tsx';
import { cn } from '@/lib/utils.ts';
import { type WalletCardMessages, walletCardMessages } from '@/shared/ui/motion/wallet-card/messages.ts';

/**
 * Copies `value` to the clipboard and swaps the copy icon for a check via the
 * library's ActionSwapIcon. Stops click propagation so it can sit inside a
 * selectable row.
 */
export function CopyButton({ value, className, labels }: { value: string; className?: string; labels?: Partial<WalletCardMessages> }) {
    const t = useMessages('walletCard', walletCardMessages, labels);
    const [copied, setCopied] = useState(false);
    const timer = useRef<number | undefined>(undefined);

    useEffect(() => () => window.clearTimeout(timer.current), []);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(value);
        } catch {
            // clipboard may be unavailable (insecure context) — swap anyway
        }
        setCopied(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), 1400);
    };

    return (
        <button
            type="button"
            aria-label={copied ? t('copied') : t('copyAddress')}
            onClick={(e) => {
                e.stopPropagation();
                copy();
            }}
            className={cn(
                'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground',
                className,
            )}>
            <ActionSwapIcon value={copied ? 'check' : 'copy'} animation="cascade" className="h-3.5 w-3.5">
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            </ActionSwapIcon>
        </button>
    );
}
