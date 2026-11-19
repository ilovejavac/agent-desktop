// beUI registry · scroll-to · https://beui.dev/r/scroll-to.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { type ScrollTarget, type ScrollToOptions, useSmoothScroll } from '@/shared/ui/motion/smooth-scroll.tsx';
import { cn } from '@/lib/utils.ts';

export interface ScrollToProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
    /** Where to scroll: px offset, selector string or element. */
    to: ScrollTarget;
    /** Extra px offset from the target (e.g. to clear a sticky header). */
    offset?: number;
    /** Override the ease duration in seconds. */
    duration?: number;
    children: ReactNode;
    className?: string;
}

/**
 * Button that smooth-scrolls to a target via the active SmoothScroll provider
 * (or native scroll as a fallback). Respects reduced motion — jumps instantly.
 */
export function ScrollTo({ to, offset, duration, children, className, ...rest }: ScrollToProps) {
    const { scrollTo } = useSmoothScroll();
    const options: ScrollToOptions = { offset, duration };
    return (
        <button type="button" onClick={() => scrollTo(to, options)} className={cn(className)} {...rest}>
            {children}
        </button>
    );
}
