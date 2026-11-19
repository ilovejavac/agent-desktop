// beUI registry · registry:components/charts/bar-chart/legend.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { XYLegend } from '@/shared/ui/charts/xy/legend.tsx';
import { useBarChart } from '@/shared/ui/charts/bar-chart/context.tsx';

export interface BarChartLegendProps {
    className?: string;
}

/** Toggle a series to hide it; its bars collapse and the axis rescales. */
export function BarChartLegend({ className }: BarChartLegendProps) {
    const { rows, hidden, toggle, setHovered, canHover, xy } = useBarChart();
    return (
        <XYLegend
            rows={rows}
            hidden={hidden}
            onToggle={toggle}
            onHover={setHovered}
            canHover={canHover}
            label={xy('series')}
            className={className}
        />
    );
}
