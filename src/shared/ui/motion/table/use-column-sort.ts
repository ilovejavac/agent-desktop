// beUI registry · registry:components/motion/table/use-column-sort.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { useCallback, useMemo, useState } from 'react';
import type { SortState, TableColumn, TableRow } from '@/shared/ui/motion/table/types.ts';
import { readSortValue } from '@/shared/ui/motion/table/utils.ts';

export function useColumnSort<T>({
    rows,
    columns,
    sort: sortProp,
    defaultSort = null,
    onSortChange,
}: {
    rows: TableRow<T>[];
    columns: TableColumn<T>[];
    sort?: SortState | null;
    defaultSort?: SortState | null;
    onSortChange?: (sort: SortState | null) => void;
}) {
    const [internalSort, setInternalSort] = useState<SortState | null>(defaultSort);
    const sort = sortProp !== undefined ? sortProp : internalSort;

    const commit = useCallback(
        (next: SortState | null) => {
            if (sortProp === undefined) setInternalSort(next);
            onSortChange?.(next);
        },
        [sortProp, onSortChange],
    );

    const toggleSort = useCallback(
        (key: string) => {
            if (!sort || sort.key !== key) {
                commit({ key, direction: 'asc' });
            } else if (sort.direction === 'asc') {
                commit({ key, direction: 'desc' });
            } else {
                commit(null);
            }
        },
        [sort, commit],
    );

    const sortedRows = useMemo(() => {
        if (!sort) return rows;
        const column = columns.find((c) => c.key === sort.key);
        if (!column) return rows;
        const copy = [...rows];
        copy.sort((a, b) => {
            const av = readSortValue(a.row, column);
            const bv = readSortValue(b.row, column);
            let cmp: number;
            if (typeof av === 'number' && typeof bv === 'number') {
                cmp = av - bv;
            } else {
                cmp = String(av).localeCompare(String(bv));
            }
            return sort.direction === 'asc' ? cmp : -cmp;
        });
        return copy;
    }, [rows, sort, columns]);

    return { sort, sortedRows, toggleSort };
}
