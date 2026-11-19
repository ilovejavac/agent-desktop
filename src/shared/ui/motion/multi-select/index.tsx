// beUI registry · registry:components/motion/multi-select/index.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
export { MultiSelectContent, type MultiSelectContentProps } from '@/shared/ui/motion/multi-select/content.tsx';
export { MultiSelect, type MultiSelectFilter, type MultiSelectProps } from '@/shared/ui/motion/multi-select/context.tsx';
export {
    MultiSelectEmpty,
    type MultiSelectEmptyProps,
    MultiSelectGroup,
    type MultiSelectGroupProps,
    MultiSelectItem,
    type MultiSelectItemProps,
    MultiSelectLabel,
    type MultiSelectLabelProps,
    MultiSelectList,
    type MultiSelectListProps,
    MultiSelectSeparator,
    type MultiSelectSeparatorProps,
} from '@/shared/ui/motion/multi-select/list.tsx';
export { type MultiSelectMessages, multiSelectMessages } from '@/shared/ui/motion/multi-select/messages.ts';
export {
    MultiSelectInput,
    type MultiSelectInputProps,
    MultiSelectTrigger,
    type MultiSelectTriggerProps,
    MultiSelectValue,
    type MultiSelectValueProps,
} from '@/shared/ui/motion/multi-select/trigger.tsx';
