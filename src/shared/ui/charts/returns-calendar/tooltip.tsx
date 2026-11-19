// beUI registry · registry:components/charts/returns-calendar/tooltip.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { type ReactNode, useMemo, useState } from 'react';
import { NumberTicker } from '@/shared/ui/motion/number-ticker.tsx';
import { Tooltip } from '@/shared/ui/motion/tooltip.tsx';
import { cn } from '@/lib/utils.ts';
import { useReturnsCalendar } from '@/shared/ui/charts/returns-calendar/context.ts';
import type { ReturnsCalendarCell, ReturnsCalendarTooltipData } from '@/shared/ui/charts/returns-calendar/types.ts';
import { DOWN, ink, UP } from '@/shared/ui/charts/returns-calendar/utils.ts';

export function ReturnsCalendarTooltip({
    children,
    className,
}: {
    children?: ReactNode | ((data: ReturnsCalendarTooltipData) => ReactNode);
    className?: string;
}) {
    const { gridRef, tooltipId, tip, tipValue, tipLabel, tipNote } = useReturnsCalendar();
    const [dismissed, setDismissed] = useState<ReturnsCalendarCell | null>(null);
    const anchorRef = useMemo(
        () => ({
            get current() {
                return tip ? (gridRef.current?.querySelector<HTMLElement>(`[data-return-cell="${tip.y}-${tip.m}"]`) ?? null) : null;
            },
        }),
        [gridRef, tip],
    );
    const data = { label: tipLabel, value: tipValue, note: tipNote };
    return (
        <Tooltip
            key={tip ? `${tip.y}-${tip.m}` : 'closed'}
            open={tip !== null && dismissed !== tip}
            onOpenChange={(open) => {
                if (!open) setDismissed(tip);
            }}
            id={tooltipId}
            anchorRef={anchorRef}
            className={cn('flex items-center gap-1.5', className)}
            content={
                typeof children === 'function'
                    ? children(data)
                    : (children ?? (
                          <>
                              <span className="text-muted-foreground">{tipLabel}</span>
                              <span
                                  className="inline-flex items-center font-mono tabular-nums"
                                  style={{ color: ink(tipValue >= 0 ? UP : DOWN) }}>
                                  <NumberTicker
                                      value={Math.round(Math.abs(tipValue) * 10)}
                                      format={(v) => (v / 10).toFixed(1)}
                                      prefix={tipValue >= 0 ? '+' : '−'}
                                      suffix="%"
                                      duration={0.35}
                                      startOnView={false}
                                  />
                              </span>
                              {tipNote ? <span className="text-muted-foreground">{tipNote}</span> : null}
                          </>
                      ))
            }
        />
    );
}
