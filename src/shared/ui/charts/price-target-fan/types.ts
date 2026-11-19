// beUI registry · registry:components/charts/price-target-fan/types.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ReactNode } from 'react';
import type { PriceTargetFanMessages } from '@/shared/ui/charts/price-target-fan/messages.ts';

export interface PriceTarget {
    key: string;
    price: number;
    analysts: number;
    /** Any CSS color; the projection, its dot and its label take it. */
    color?: string;
}

export interface PriceHistoryPoint {
    date: string;
    price: number;
}

export type PriceTargetFanActive = { type: 'history'; date: string } | { type: 'target'; key: string };

export interface PriceTargetFanProps {
    /** Accessible name of the chart. */
    label?: string;
    /** Last traded price; the history walks to this point. */
    current: number;
    /** High, mean and low targets, in that order. */
    targets: [PriceTarget, PriceTarget, PriceTarget];
    /** Axis labels, oldest to horizon. */
    dates?: { start?: string; mid?: string; horizon?: string };
    /** Actual prices, oldest first, using ISO dates. Empty history renders only the current price and targets. */
    history?: PriceHistoryPoint[];
    children?: ReactNode;
    active?: PriceTargetFanActive | null;
    defaultActive?: PriceTargetFanActive | null;
    onActiveChange?: (active: PriceTargetFanActive | null) => void;
    /** Override any built-in string. */
    labels?: Partial<PriceTargetFanMessages>;
    className?: string;
}
