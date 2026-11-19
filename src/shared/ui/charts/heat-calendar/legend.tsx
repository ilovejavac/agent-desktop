// beUI registry · registry:components/charts/heat-calendar/legend.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { cn } from '@/lib/utils.ts';
import { useHeatCalendar } from '@/shared/ui/charts/heat-calendar/context.ts';
import { STEPS } from '@/shared/ui/charts/heat-calendar/utils.ts';

export function HeatCalendarLegend({ className }: { className?: string }) {
    const { start, end, step, setStep, fill, canHover, reduce, t, formats } = useHeatCalendar();
    return (
        <div className={cn('mt-3 flex flex-wrap items-center justify-between gap-3', className)}>
            <span className="text-xs text-muted-foreground">
                {start && end ? t('range', { start: formats.range.format(start), end: formats.range.format(end) }) : '\u00a0'}
            </span>
            {/* hovering a step keeps only cells of that level lit, so the legend doubles as a filter */}
            <span className="flex items-center gap-1" onPointerLeave={() => setStep(null)}>
                <span className="mr-0.5 text-xs text-muted-foreground">{t('less')}</span>
                {STEPS.map((s, i) => (
                    <button
                        type="button"
                        aria-label={t('level', { level: i })}
                        aria-pressed={step === i}
                        key={s}
                        onPointerEnter={() => {
                            if (canHover) setStep(i);
                        }}
                        onFocus={() => setStep(i)}
                        onBlur={() => setStep(null)}
                        onClick={() => setStep(step === i ? null : i)}
                        className="size-3 rounded-[3px] transition-transform duration-150"
                        style={{ background: fill(i), transform: !reduce && step === i ? 'scale(1.25)' : undefined }}
                    />
                ))}
                <span className="ml-0.5 text-xs text-muted-foreground">{t('more')}</span>
            </span>
        </div>
    );
}
