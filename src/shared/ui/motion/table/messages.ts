// beUI registry · registry:components/motion/table/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { useMessages } from '@/lib/i18n.tsx';

/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const tableMessages = {
    empty: 'No data',
    selectAll: 'Select all rows',
    selectRow: 'Select row {row}',
    cellLabel: '{column} for row {row}',
    cellPlaceholder: 'Empty',
    columnOptions: '{column} column options',
    reorderColumn: 'Reorder {column} column',
    renameColumn: 'Rename {column} column',
    resizeColumn: 'Resize {column} column',
    rowOptions: 'Row {row} options',
    insertBefore: 'Insert before',
    insertAfter: 'Insert after',
    deleteColumn: 'Delete column',
    deleteRow: 'Delete row',
};

export type TableMessages = typeof tableMessages;

/** The resolved translator the root hands to its parts. */
export type TableTranslate = ReturnType<typeof useMessages<TableMessages>>;
