// beUI registry · registry:components/motion/availability-scheduler/time-select.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/motion/select.tsx';
import type { TimeOption } from '@/shared/ui/motion/availability-scheduler/types.ts'; // Time field: the library Select, with the option list capped so the panel

// Time field: the library Select, with the option list capped so the panel
// measures a small height and scrolls instead of unfolding all 48 options.
export function TimeSelect({
    value,
    onChange,
    open,
    onOpenChange,
    options,
}: {
    value: string;
    onChange: (v: string) => void;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    options: TimeOption[];
}) {
    return (
        <Select value={value} onValueChange={onChange} open={open} onOpenChange={onOpenChange} className="w-full">
            <SelectTrigger className="tabular-nums">
                <SelectValue className="whitespace-nowrap" />
            </SelectTrigger>
            <SelectContent>
                <div className="max-h-56 overflow-y-auto overscroll-contain">
                    {options.map((o) => (
                        <SelectItem key={o.value} value={o.value} className="tabular-nums">
                            {o.label}
                        </SelectItem>
                    ))}
                </div>
            </SelectContent>
        </Select>
    );
}
