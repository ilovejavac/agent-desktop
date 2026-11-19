// beUI registry · registry:components/charts/xy/data-table.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { XYChartT } from '@/shared/ui/charts/xy/messages.ts';
import type { XYRow } from '@/shared/ui/charts/xy/model.ts';

/** Every value stays readable by screen readers without a tab stop per mark. */
export function XYDataTable({
    label,
    rows,
    categories,
    formatValue,
    t,
}: {
    label: string;
    rows: readonly XYRow[];
    categories: readonly string[];
    formatValue: (value: number) => string;
    t: XYChartT;
}) {
    return (
        <div className="sr-only">
            <table>
                <caption>{t('dataCaption', { label })}</caption>
                <thead>
                    <tr>
                        <th scope="col">{t('category')}</th>
                        {rows.map((row) => (
                            <th key={row.id} scope="col">
                                {row.name}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {categories.map((category, i) => (
                        <tr key={category}>
                            <th scope="row">{category}</th>
                            {rows.map((row) => {
                                const value = row.values[i];
                                return <td key={row.id}>{value === null ? t('noData') : formatValue(value)}</td>;
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
