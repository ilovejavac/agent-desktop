// beUI registry · registry:components/motion/table/utils.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { ReactNode } from 'react';
import type { TableColumn } from '@/shared/ui/motion/table/types.ts';

export const CHECKBOX_PX = 48;
export const CHECKBOX_WIDTH = `${CHECKBOX_PX}px`;

/** Highlights the top edge of the active column's header cell. */
export const COLUMN_ACTIVE_SHADOW = 'inset 0 1px 0 var(--color-primary)';

export function alignFlex(align: TableColumn<unknown>['align']) {
    if (align === 'right') return 'justify-end';
    if (align === 'center') return 'justify-center';
    return 'justify-start';
}

export function alignText(align: TableColumn<unknown>['align']) {
    if (align === 'right') return 'text-right';
    if (align === 'center') return 'text-center';
    return 'text-left';
}

export function readCell<T>(row: T, column: TableColumn<T>): ReactNode {
    if (column.cell) return column.cell(row);
    return (row as Record<string, ReactNode>)[column.key];
}

export function readSortValue<T>(row: T, column: TableColumn<T>): string | number {
    if (column.sortValue) return column.sortValue(row);
    return (row as Record<string, string | number>)[column.key];
}
