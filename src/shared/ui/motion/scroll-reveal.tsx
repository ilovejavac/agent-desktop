// beUI registry · scroll-reveal · https://beui.dev/r/scroll-reveal.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { motion, useInView, useReducedMotion } from 'motion/react';
import { type ReactNode, type RefObject, useRef } from 'react';

import { EASE_OUT } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

export interface ScrollRevealProps {
    children: ReactNode;
    /** Slide distance in px before reveal. */
    y?: number;
    /** Enter blur in px (kept ≤ 10 per motion conventions). */
    blur?: number;
    /** Reveal duration in seconds. */
    duration?: number;
    delay?: number;
    /** Reveal only once (default) or every time it enters view. */
    once?: boolean;
    /** Portion of the element that must be visible to trigger. */
    amount?: 'some' | 'all' | number;
    /** Scroll root for contained scroll areas. Defaults to the viewport. */
    root?: RefObject<Element | null>;
    className?: string;
}

export function ScrollReveal({
    children,
    y = 16,
    blur = 8,
    duration = 0.6,
    delay = 0,
    once = true,
    amount = 0.3,
    root,
    className,
}: ScrollRevealProps) {
    const reduce = useReducedMotion();
    const ref = useRef<HTMLDivElement>(null);
    const inView = useInView(ref, { root, once, amount });

    const hidden = reduce ? { opacity: 0 } : { opacity: 0, y, filter: `blur(${blur}px)` };
    const shown = reduce ? { opacity: 1 } : { opacity: 1, y: 0, filter: 'blur(0px)' };

    return (
        <motion.div
            ref={ref}
            initial={hidden}
            animate={inView ? shown : hidden}
            transition={{ duration, ease: EASE_OUT, delay }}
            className={cn(className)}>
            {children}
        </motion.div>
    );
}
