// beUI registry · registry:components/charts/bump-chart/context.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { useReducedMotion } from 'motion/react';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { useHoverCapable } from '@/lib/hooks/use-hover-capable.ts';
import { useMessages } from '@/lib/i18n.tsx';
import { type BumpChartMessages, bumpChartMessages } from '@/shared/ui/charts/bump-chart/messages.ts';
import { buildBumpChart, type BumpSeries } from '@/shared/ui/charts/bump-chart/model.ts';

export interface BumpChartProps {
    series: readonly BumpSeries[];
    /** Unique period labels, in chronological order. */
    periods: readonly string[];
    /** Pinned series ID. Null clears the selection. */
    active?: string | null;
    defaultActive?: string | null;
    onActiveChange?: (id: string | null) => void;
    label?: string;
    /** Override any built-in string. */
    labels?: Partial<BumpChartMessages>;
    children?: ReactNode;
    className?: string;
}

export function useBumpChartModel({ series, periods, active, defaultActive = null, onActiveChange, label, labels }: BumpChartProps) {
    const t = useMessages('bumpChart', bumpChartMessages, labels);
    const model = buildBumpChart(series, periods.length);
    const [internal, setInternal] = useState(defaultActive);
    const [hovered, setHovered] = useState<string | null>(null);
    const [focused, setFocused] = useState<string | null>(null);
    const valid = (id: string | null) => id != null && model.rows.some((row) => row.id === id);
    // Clear removed identities in this render so reappearing data cannot revive them.
    if (internal !== null && !valid(internal)) setInternal(null);
    if (hovered !== null && !valid(hovered)) setHovered(null);
    if (focused !== null && !valid(focused)) setFocused(null);
    const selected = active === undefined ? internal : active;
    const pinned = valid(selected) ? selected : null;
    const highlighted = valid(hovered) ? hovered : valid(focused) ? focused : pinned;
    const select = (id: string | null) => {
        if (active === undefined) setInternal(id);
        onActiveChange?.(id);
    };
    return {
        ...model,
        periods,
        label: label ?? t('label'),
        t,
        pinned,
        highlighted,
        select,
        setHovered,
        setFocused,
        reduce: useReducedMotion(),
        canHover: useHoverCapable(),
    };
}

export const BumpChartContext = createContext<ReturnType<typeof useBumpChartModel> | null>(null);
export function useBumpChart() {
    const context = useContext(BumpChartContext);
    if (!context) throw new Error('Bump chart parts must be rendered inside BumpChart.');
    return context;
}
