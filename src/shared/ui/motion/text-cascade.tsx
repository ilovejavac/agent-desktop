// beUI registry · text-cascade · https://beui.dev/r/text-cascade.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { ActionSwapText } from '@/shared/ui/motion/action-swap.tsx';

export interface TextCascadeProps {
    /** Current text. Changing it cascades the letters to the new value. */
    text: string;
    className?: string;
}

/**
 * Letter-by-letter slot roll for standalone text — the old letters drop away
 * as the new ones land, left to right. Same motion as the action-swap
 * cascade variant, with a text-first API.
 */
export function TextCascade({ text, className }: TextCascadeProps) {
    return (
        <ActionSwapText value={text} animation="cascade" className={className}>
            {text}
        </ActionSwapText>
    );
}
