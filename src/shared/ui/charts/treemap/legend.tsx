// beUI registry · registry:components/charts/treemap/legend.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { cn } from '@/lib/utils.ts';
import { useTreemap } from '@/shared/ui/charts/treemap/context.ts';

export interface TreemapLegendProps {
    className?: string;
    showValues?: boolean;
}

export function TreemapLegend({ className, showValues = false }: TreemapLegendProps) {
    const { nodes, formatValue, t } = useTreemap();
    if (!nodes.length) return null;
    return (
        <ul aria-label={t('legend')} className={cn('flex flex-wrap gap-x-5 gap-y-2 text-xs', className)}>
            {nodes.map((node) => (
                <li key={node.id} className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: node.color }} />
                    <span className="text-muted-foreground">{node.label}</span>
                    {showValues ? <span className="font-mono tabular-nums">{formatValue(node.value)}</span> : null}
                </li>
            ))}
        </ul>
    );
}
