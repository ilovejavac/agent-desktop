// beUI registry · registry:components/motion/table/skeleton-rows.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { cn } from '@/lib/utils.ts';
import type { TableColumn } from '@/shared/ui/motion/table/types.ts';
import { alignText } from '@/shared/ui/motion/table/utils.ts';

export function SkeletonRows<T>({
    count,
    columns,
    selectable,
    rowHeight,
}: {
    count: number;
    columns: TableColumn<T>[];
    selectable: boolean;
    rowHeight: number;
}) {
    return (
        <>
            {Array.from({ length: count }, (_, r) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
                <tr key={r} style={{ height: rowHeight }} className="border-border/60 border-b">
                    {selectable ? <td /> : null}
                    {columns.map((column) => (
                        <td key={column.key} className={cn('px-4', alignText(column.align))}>
                            <div
                                className={cn(
                                    'h-3 animate-pulse rounded-full bg-muted',
                                    column.align === 'right' ? 'ml-auto w-10' : 'w-2/3',
                                )}
                            />
                        </td>
                    ))}
                    <td aria-hidden />
                </tr>
            ))}
        </>
    );
}
