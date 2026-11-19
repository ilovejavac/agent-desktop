// beUI registry · registry:components/charts/heat-calendar/tooltip.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { type ReactNode, useMemo, useState } from 'react';
import { NumberTicker } from '@/shared/ui/motion/number-ticker.tsx';
import { Tooltip } from '@/shared/ui/motion/tooltip.tsx';
import { cn } from '@/lib/utils.ts';
import { useHeatCalendar } from '@/shared/ui/charts/heat-calendar/context.ts';

export function HeatCalendarTooltip({
    children,
    className,
}: {
    children?: ReactNode | ((data: NonNullable<ReturnType<typeof useHeatCalendar>['tooltip']>) => ReactNode);
    className?: string;
}) {
    const { gridRef, tooltipId, tip, tooltip, unit, t, formats } = useHeatCalendar();
    const [dismissed, setDismissed] = useState<typeof tip>(null);
    const anchorRef = useMemo(
        () => ({
            get current() {
                return tip ? (gridRef.current?.querySelector<HTMLElement>(`[data-heat-cell="${tip.w}-${tip.d}"]`) ?? null) : null;
            },
        }),
        [gridRef, tip],
    );
    return (
        <Tooltip
            key={tip ? `${tip.w}-${tip.d}` : 'closed'}
            open={tooltip !== null && dismissed !== tip}
            onOpenChange={(open) => {
                if (!open) setDismissed(tip);
            }}
            id={tooltipId}
            anchorRef={anchorRef}
            className={cn('flex flex-wrap items-center gap-1.5', className)}
            content={
                tooltip &&
                (typeof children === 'function'
                    ? children(tooltip)
                    : (children ?? (
                          <>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                  <NumberTicker
                                      value={tooltip.days > 1 ? tooltip.total : tooltip.count}
                                      duration={0.35}
                                      startOnView={false}
                                  />{' '}
                                  {unit}
                              </span>
                              <span className="text-muted-foreground">
                                  {tooltip.days > 1 && tooltip.startDate && tooltip.endDate
                                      ? t('range', {
                                            start: formats.range.format(tooltip.startDate),
                                            end: formats.range.format(tooltip.endDate),
                                        })
                                      : formats.day.format(tooltip.date)}
                              </span>
                              {tooltip.days > 1 ? <span className="text-muted-foreground">{t('days', { days: tooltip.days })}</span> : null}
                          </>
                      )))
            }
        />
    );
}
