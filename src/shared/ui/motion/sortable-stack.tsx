// beUI registry · sortable-stack · https://beui.dev/r/sortable-stack.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
// Preserve imports from the original registry installation.
export { SortableList, SortableList as SortableStack } from '@/shared/ui/motion/sortable-list.tsx';
export type { SortableListProps, SortableListProps as SortableStackProps } from '@/shared/ui/motion/sortable-list.tsx';
export {
    SortableListGroup,
    SortableListItem,
    SortableListHandle,
    SortableListItemContent,
    SortableListUndo,
    useSortableList,
} from '@/shared/ui/motion/sortable-list.tsx';
export type {
    SortableListGroupProps,
    SortableListItemProps,
    SortableListHandleProps,
    SortableListItemContentProps,
    SortableListUndoProps,
} from '@/shared/ui/motion/sortable-list.tsx';
