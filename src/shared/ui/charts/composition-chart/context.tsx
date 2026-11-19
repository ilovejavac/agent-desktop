// beUI registry · registry:components/charts/composition-chart/context.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { useReducedMotion } from 'motion/react';
import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';
import { useHoverCapable } from '@/lib/hooks/use-hover-capable.ts';
import { useMessages } from '@/lib/i18n.tsx';
import {
    type CompositionChartMessages,
    compositionChartMessages
} from '@/shared/ui/charts/composition-chart/messages.ts';
import { buildComposition, type CompositionSeries } from '@/shared/ui/charts/composition-chart/model.ts';

export interface CompositionChartProps {
    series: readonly CompositionSeries[];
    /** Unique labels in chronological order. */
    periods: readonly string[];
    view?: 'bar' | 'area';
    period?: string;
    defaultPeriod?: string;
    onPeriodChange?: (period: string) => void;
    formatValue?: (value: number) => string;
    label?: string;
    /** Override any built-in string. */
    labels?: Partial<CompositionChartMessages>;
    className?: string;
    children?: ReactNode;
}

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
export function useCompositionModel({
    series,
    periods,
    view = 'bar',
    period,
    defaultPeriod,
    onPeriodChange,
    formatValue = (value) => number.format(value),
    label: customLabel,
    labels,
}: CompositionChartProps) {
    const t = useMessages('compositionChart', compositionChartMessages, labels);
    const label = customLabel ?? t('label');
    const model = useMemo(() => buildComposition(series, periods), [series, periods]);
    const [internal, setInternal] = useState(defaultPeriod);
    const [pinned, setPinned] = useState<string | null>(null);
    const [hovered, setHovered] = useState<string | null>(null);
    const [focused, setFocused] = useState<string | null>(null);
    const validSeries = (id: string | null) => model.rows.some((row) => row.id === id);
    if (internal !== undefined && !model.columns.some((column) => column.id === internal)) setInternal(undefined);
    if (pinned !== null && !validSeries(pinned)) setPinned(null);
    if (hovered !== null && !validSeries(hovered)) setHovered(null);
    if (focused !== null && !validSeries(focused)) setFocused(null);
    const selected = period === undefined ? internal : period;
    const found = model.columns.findIndex((column) => column.id === selected);
    const index = found >= 0 ? found : model.columns.length - 1;
    const select = (next: string) => {
        if (period === undefined) setInternal(next);
        if (next !== model.columns[index]?.id) onPeriodChange?.(next);
    };
    const highlight = [hovered, focused, pinned].find((id) => id !== null && validSeries(id)) ?? null;
    return {
        ...model,
        index,
        column: model.columns[index],
        select,
        view,
        label,
        t,
        formatValue,
        pinned,
        setPinned,
        highlight,
        setHovered,
        setFocused,
        reduce: useReducedMotion(),
        canHover: useHoverCapable(),
    };
}

export const CompositionContext = createContext<ReturnType<typeof useCompositionModel> | null>(null);
export function useCompositionChart() {
    const context = useContext(CompositionContext);
    if (!context) throw new Error('Composition chart parts must be rendered inside CompositionChart.');
    return context;
}
