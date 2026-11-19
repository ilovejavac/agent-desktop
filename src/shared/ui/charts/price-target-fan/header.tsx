// beUI registry · registry:components/charts/price-target-fan/header.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ReactNode } from 'react';
import { NumberTicker } from '@/shared/ui/motion/number-ticker.tsx';
import { cn } from '@/lib/utils.ts';
import { usePriceTargetFan } from '@/shared/ui/charts/price-target-fan/context.ts';
import { ink, LOW, UP } from '@/shared/ui/charts/price-target-fan/utils.ts';

export function PriceTargetFanHeader({ children, className }: { children?: ReactNode; className?: string }) {
    const { head, headPct, t } = usePriceTargetFan();
    return (
        <div className={cn('mb-1 flex items-end justify-between px-1', className)}>
            {children ?? (
                <div className="flex flex-wrap items-center gap-2">
                    <NumberTicker
                        value={Math.round(head.price * 100)}
                        format={(v) => (v / 100).toFixed(2)}
                        prefix="$"
                        duration={0.5}
                        className="font-mono text-2xl font-semibold tabular-nums tracking-tight text-foreground"
                    />
                    <span
                        className="font-mono text-xs font-medium tabular-nums"
                        style={{ color: ink((head.color as string | undefined) ?? (headPct >= 0 ? UP : LOW)) }}>
                        <NumberTicker
                            value={Math.round(Math.abs(headPct) * 10)}
                            format={(v) => (v / 10).toFixed(1)}
                            prefix={headPct >= 0 ? '+' : '−'}
                            suffix="%"
                            duration={0.5}
                        />
                    </span>
                    <span className="text-xs text-muted-foreground">{t('target', { key: head.key })}</span>
                </div>
            )}
        </div>
    );
}
