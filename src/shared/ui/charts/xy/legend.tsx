// beUI registry · registry:components/charts/xy/legend.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { cn } from '@/lib/utils.ts';
import type { XYRow } from '@/shared/ui/charts/xy/model.ts';

export interface XYLegendProps {
    rows: readonly XYRow[];
    hidden: readonly string[];
    onToggle: (id: string) => void;
    onHover: (id: string | null) => void;
    canHover: boolean;
    label: string;
    className?: string;
}

/** Each entry is a toggle: pressed means the series is drawn. */
export function XYLegend({ rows, hidden, onToggle, onHover, canHover, label, className }: XYLegendProps) {
    return (
        <ul aria-label={label} className={cn('flex flex-wrap items-center gap-x-1 gap-y-1 text-xs', className)}>
            {rows.map((row) => {
                const shown = !hidden.includes(row.id);
                return (
                    <li key={row.id}>
                        <button
                            type="button"
                            aria-pressed={shown}
                            onClick={() => onToggle(row.id)}
                            onPointerEnter={() => {
                                if (canHover && shown) onHover(row.id);
                            }}
                            onPointerLeave={() => onHover(null)}
                            onFocus={() => {
                                if (shown) onHover(row.id);
                            }}
                            onBlur={() => onHover(null)}
                            className={cn(
                                'flex min-h-9 items-center gap-2 rounded-md px-2 text-muted-foreground transition-[color,opacity] duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                                !shown && 'opacity-50',
                            )}>
                            <span
                                aria-hidden="true"
                                className={cn('size-2.5 shrink-0 rounded-full border-2 transition-colors duration-150')}
                                style={{ borderColor: row.color, backgroundColor: shown ? row.color : 'transparent' }}
                            />
                            <span className={cn(!shown && 'line-through decoration-muted-foreground/60')}>{row.name}</span>
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}
