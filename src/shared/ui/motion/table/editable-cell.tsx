// beUI registry · registry:components/motion/table/editable-cell.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
export function EditableCell({
    value,
    label,
    placeholder,
    onChange,
}: {
    value: string;
    label: string;
    placeholder: string;
    onChange: (next: string) => void;
}) {
    return (
        <input
            value={value}
            aria-label={label}
            size={1}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="-mx-2 w-full min-w-0 appearance-none rounded-md border-0 bg-transparent px-2 py-1 text-foreground outline-none transition-colors placeholder:text-muted-foreground/40 focus:bg-muted focus:ring-1 focus:ring-ring"
        />
    );
}
