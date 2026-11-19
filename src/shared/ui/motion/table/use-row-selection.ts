// beUI registry · registry:components/motion/table/use-row-selection.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { useCallback, useMemo, useState } from 'react';
import type { TableRow } from '@/shared/ui/motion/table/types.ts';

export function useRowSelection<T>({
    sortedRows,
    selectedRowIds,
    defaultSelectedRowIds,
    onSelectionChange,
}: {
    sortedRows: TableRow<T>[];
    selectedRowIds?: string[];
    defaultSelectedRowIds?: string[];
    onSelectionChange?: (ids: string[]) => void;
}) {
    const [internalSelected, setInternalSelected] = useState<Set<string>>(() => new Set(defaultSelectedRowIds));
    const selected = useMemo(
        () => (selectedRowIds !== undefined ? new Set(selectedRowIds) : internalSelected),
        [selectedRowIds, internalSelected],
    );

    const commit = useCallback(
        (next: Set<string>) => {
            if (selectedRowIds === undefined) setInternalSelected(next);
            onSelectionChange?.([...next]);
        },
        [selectedRowIds, onSelectionChange],
    );

    const allSelected = sortedRows.length > 0 && sortedRows.every((r) => selected.has(r.id));
    const someSelected = sortedRows.some((r) => selected.has(r.id));

    const toggleAll = useCallback(() => {
        const next = new Set(selected);
        if (allSelected) {
            for (const r of sortedRows) next.delete(r.id);
        } else {
            for (const r of sortedRows) next.add(r.id);
        }
        commit(next);
    }, [allSelected, sortedRows, selected, commit]);

    const toggleRow = useCallback(
        (id: string) => {
            const next = new Set(selected);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            commit(next);
        },
        [selected, commit],
    );

    return { selected, allSelected, someSelected, toggleAll, toggleRow };
}
