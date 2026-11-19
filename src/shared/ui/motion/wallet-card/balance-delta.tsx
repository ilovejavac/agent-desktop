// beUI registry · registry:components/motion/wallet-card/balance-delta.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { TrendingDown, TrendingUp } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { EASE_OUT } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

/**
 * A transient change indicator for the balance: a tinted pill with a trend
 * arrow that pops in whenever the balance moves and persists until it moves
 * again.
 */
export function BalanceDelta({ balance, initialChange, prefix = '$' }: { balance: number; initialChange?: number; prefix?: string }) {
    const reduce = useReducedMotion();
    const prevRef = useRef(balance);
    const [delta, setDelta] = useState<{ id: number; amount: number } | null>(initialChange ? { id: 0, amount: initialChange } : null);

    // Persist the last change until the balance moves again — don't auto-hide.
    useEffect(() => {
        const diff = balance - prevRef.current;
        prevRef.current = balance;
        if (diff === 0) return;
        setDelta({ id: Date.now(), amount: diff });
    }, [balance]);

    const up = (delta?.amount ?? 0) > 0;

    return (
        <div className="mt-2 flex h-7 items-center justify-center">
            <AnimatePresence mode="wait">
                {delta ? (
                    <motion.span
                        key={delta.id}
                        initial={{ opacity: 0, y: reduce ? 0 : 6, scale: reduce ? 1 : 0.9 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: reduce ? 0 : -6, scale: reduce ? 1 : 0.9 }}
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                        className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums',
                            up
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-red-500/15 text-red-600 dark:text-red-400',
                        )}>
                        {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                        {up ? '+' : '-'}
                        {prefix}
                        {Math.abs(delta.amount).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                        })}
                    </motion.span>
                ) : null}
            </AnimatePresence>
        </div>
    );
}
