// beUI registry · registry:components/motion/table/row-handle.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { ArrowDownToLine, ArrowUpToLine, MoreVertical, Trash2 } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { TableTranslate } from '@/shared/ui/motion/table/messages.ts';
import { TableMenu } from '@/shared/ui/motion/table/table-menu.tsx';

/** The row handle, portaled so it can sit on the row's left border without the
 * scroll container clipping it. Straddles the border to bridge hover. */
export function RowHandle({
    rowEl,
    id,
    index,
    onInsertRow,
    onDeleteRow,
    onEnter,
    onLeave,
    t,
}: {
    rowEl: HTMLTableRowElement | null;
    id: string;
    index: number;
    onInsertRow?: (index: number, position: 'before' | 'after') => void;
    onDeleteRow?: (rowId: string, index: number) => void;
    onEnter: () => void;
    onLeave: () => void;
    t: TableTranslate;
}) {
    useEffect(() => {
        window.addEventListener('scroll', onLeave, true);
        return () => window.removeEventListener('scroll', onLeave, true);
    }, [onLeave]);

    if (!rowEl || typeof document === 'undefined') return null;
    const rect = rowEl.getBoundingClientRect();

    return createPortal(
        <div
            style={{
                position: 'fixed',
                top: rect.top + rect.height / 2,
                left: rect.left,
                transform: 'translate(-50%, -50%)',
                zIndex: 40,
            }}
            onPointerEnter={onEnter}
            onPointerLeave={onLeave}>
            <TableMenu
                ariaLabel={t('rowOptions', { row: index + 1 })}
                triggerClassName="flex h-6 w-2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                trigger={<MoreVertical className="h-3 w-3" />}
                items={[
                    ...(onInsertRow
                        ? [
                              {
                                  label: t('insertBefore'),
                                  icon: <ArrowUpToLine />,
                                  onSelect: () => onInsertRow(index, 'before'),
                              },
                              {
                                  label: t('insertAfter'),
                                  icon: <ArrowDownToLine />,
                                  onSelect: () => onInsertRow(index, 'after'),
                              },
                          ]
                        : []),
                    ...(onDeleteRow
                        ? [
                              {
                                  label: t('deleteRow'),
                                  icon: <Trash2 />,
                                  destructive: true,
                                  onSelect: () => onDeleteRow(id, index),
                              },
                          ]
                        : []),
                ]}
            />
        </div>,
        document.body,
    );
}
