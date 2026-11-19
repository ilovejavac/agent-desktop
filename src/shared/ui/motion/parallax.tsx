// beUI registry · parallax · https://beui.dev/r/parallax.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { motion, type MotionStyle, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react';
import { type ReactNode, type RefObject, useRef } from 'react';

import { cn } from '@/lib/utils.ts'; // Soft follow so the drift trails the scroll smoothly; looser than the UI

// Soft follow so the drift trails the scroll smoothly; looser than the UI
// springs in lib/ease.ts on purpose.
const PARALLAX_SPRING = { stiffness: 120, damping: 30, mass: 0.6 };

export interface ParallaxProps {
    children: ReactNode;
    /**
     * Drift as a fraction of the element's travel through the viewport.
     * Positive moves with the scroll (foreground), negative against it
     * (background). ~0.1–0.5 reads best.
     */
    speed?: number;
    axis?: 'x' | 'y';
    /** Scroll container for contained scroll areas. Defaults to the viewport. */
    container?: RefObject<HTMLElement | null>;
    /** Spring-smooth the drift. Disabled automatically under reduced motion. */
    spring?: boolean;
    className?: string;
}

export function Parallax({ children, speed = 0.3, axis = 'y', container, spring = true, className }: ParallaxProps) {
    const reduce = useReducedMotion();
    const ref = useRef<HTMLDivElement>(null);
    const { scrollYProgress } = useScroll({
        target: ref,
        container,
        // A container ref defined higher in the tree may attach after this hook
        // runs; useScroll waits for it rather than falling back to the page.
        offset: ['start end', 'end start'],
    });

    // progress 0→1 as the element crosses the viewport; map to a symmetric drift.
    const travel = speed * 100;
    const drift = useTransform(scrollYProgress, [0, 1], [travel, -travel]);
    const smoothed = useSpring(drift, PARALLAX_SPRING);
    const value = spring && !reduce ? smoothed : drift;

    const style: MotionStyle = reduce ? {} : axis === 'x' ? { x: value } : { y: value };

    return (
        <motion.div ref={ref} style={style} className={cn(className)}>
            {children}
        </motion.div>
    );
}
