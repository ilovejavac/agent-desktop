// beUI registry · registry:components/charts/status-bar/legend.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils.ts';
import { useStatusBar } from '@/shared/ui/charts/status-bar/context.ts';

export interface StatusBarLegendProps extends ComponentProps<'ul'> {
    showCounts?: boolean;
}

export function StatusBarLegend({ className, showCounts = false, children, ...props }: StatusBarLegendProps) {
    const { statuses, rows, t } = useStatusBar();
    return (
        <ul
            aria-label={t('legend')}
            {...props}
            data-slot="status-bar-legend"
            className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground', className)}>
            {children ??
                statuses.map((status) => (
                    <li key={status.id} className="flex items-center gap-1.5">
                        <span aria-hidden="true" className="h-3 w-1.5 rounded-full" style={{ backgroundColor: status.color }} />
                        <span>{status.label}</span>
                        {showCounts ? (
                            <span className="tabular-nums">({rows.filter((row) => row.status.id === status.id).length})</span>
                        ) : null}
                    </li>
                ))}
        </ul>
    );
}
