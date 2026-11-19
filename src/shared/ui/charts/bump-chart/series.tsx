// beUI registry · registry:components/charts/bump-chart/series.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { useId, useRef } from 'react';
import { motion, useMotionValueEvent, useTransform } from 'motion/react';
import { EASE_OUT } from '@/lib/ease.ts';
import { useBumpChart } from '@/shared/ui/charts/bump-chart/context.tsx';
import { bumpPath, PLOT } from '@/shared/ui/charts/bump-chart/model.ts';
import type { BumpPosition } from '@/shared/ui/charts/bump-chart/use-geometry.ts';

type Row = ReturnType<typeof useBumpChart>['rows'][number];

export function BumpChartSeriesPath({ row, positions, index }: { row: Row; positions: (BumpPosition | null)[]; index: number }) {
    const { height, highlighted, setHovered, canHover, reduce } = useBumpChart();
    const clip = useId();
    const values = positions.flatMap((point) => (point ? [point.x, point.y] : []));
    const path = useTransform(values, (coordinates: number[]) => {
        let cursor = 0;
        const points = positions.map((point) => (point ? { x: coordinates[cursor++], y: coordinates[cursor++] } : null));
        return bumpPath(
            points.map((point) => point?.y ?? null),
            (i) => points[i]?.x ?? 0,
            (value) => value,
        );
    });
    const last = positions.at(-1);
    const labelTransform = useTransform(values, () => `translate(${last?.x.get() ?? 0} ${last?.y.get() ?? 0})`);
    const labelRef = useRef<SVGGElement>(null);
    useMotionValueEvent(labelTransform, 'change', (transform) => {
        labelRef.current?.setAttribute('transform', transform);
    });
    const dimmed = highlighted !== null && highlighted !== row.id;
    return (
        <motion.g
            initial={{ opacity: 0 }}
            animate={{ opacity: dimmed ? 0.22 : 1 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            onPointerEnter={() => {
                if (canHover) setHovered(row.id);
            }}
            onPointerLeave={() => setHovered(null)}>
            <defs>
                <clipPath id={clip}>
                    <motion.rect
                        x="0"
                        y="0"
                        width={PLOT.width}
                        height={height}
                        initial={reduce ? false : { transform: 'scaleX(0)' }}
                        animate={{ transform: 'scaleX(1)' }}
                        transition={{ duration: 0.28, delay: Math.min(index, 4) * 0.025, ease: EASE_OUT }}
                    />
                </clipPath>
            </defs>
            <g clipPath={`url(#${clip})`}>
                {/* SVG geometry must reshape with the animated points; transforming a whole path cannot express new ranks. */}
                <motion.path d={path} stroke={row.color} strokeWidth="2" fill="none" />
                <motion.path
                    d={path}
                    stroke={row.color}
                    strokeWidth="5"
                    fill="none"
                    initial={false}
                    animate={{ opacity: highlighted === row.id ? 0.16 : 0 }}
                    transition={{ duration: 0.18, ease: EASE_OUT }}
                />
                <motion.path d={path} stroke="transparent" strokeWidth="16" fill="none" />
            </g>
            {last && (
                <g ref={labelRef} transform={labelTransform.get()}>
                    <text x="18" dominantBaseline="central" fill={row.color} className="text-[10px] font-medium">
                        {row.name.length > 12 ? `${row.name.slice(0, 11)}…` : row.name}
                        <title>{row.name}</title>
                    </text>
                </g>
            )}
        </motion.g>
    );
}
