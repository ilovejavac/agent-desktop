// beUI registry · registry:components/motion/multi-select/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { useMessages } from '@/lib/i18n.tsx';

/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const multiSelectMessages = {
    valuePlaceholder: 'Select options',
    removeValue: 'Remove {label}',
    inputLabel: 'Search options',
    inputPlaceholder: 'Search…',
    listLabel: 'Options',
    empty: 'No options found.',
};

export type MultiSelectMessages = typeof multiSelectMessages;

/** The resolved translator the root hands to its parts. */
export type MultiSelectTranslate = ReturnType<typeof useMessages<MultiSelectMessages>>;
