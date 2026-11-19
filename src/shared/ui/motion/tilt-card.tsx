// beUI registry · tilt-card · https://beui.dev/r/tilt-card.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { type ReactNode, useRef } from 'react';
import { SPRING_MOUSE } from '@/lib/ease.ts';
import { useHoverCapable } from '@/lib/hooks/use-hover-capable.ts';
import { cn } from '@/lib/utils.ts';

export interface TiltCardProps {
    children: ReactNode;
    max?: number;
    glare?: boolean;
    className?: string;
}

export function TiltCard({ children, max = 12, glare = true, className }: TiltCardProps) {
    const ref = useRef<HTMLDivElement>(null);
    const reduce = useReducedMotion();
    const canHover = useHoverCapable();
    // Decorative cursor-follow: skip on touch (phantom hover) and reduced motion.
    const enabled = !reduce && canHover;
    const rx = useMotionValue(0);
    const ry = useMotionValue(0);
    const gx = useMotionValue(50);
    const gy = useMotionValue(50);

    const srx = useSpring(rx, SPRING_MOUSE);
    const sry = useSpring(ry, SPRING_MOUSE);

    const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
        const el = ref.current;
        if (!el || !enabled) return;
        const rect = el.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        ry.set((px - 0.5) * max);
        rx.set((0.5 - py) * max);
        gx.set(px * 100);
        gy.set(py * 100);
    };

    const onLeave = () => {
        rx.set(0);
        ry.set(0);
    };

    const transform = useMotionTemplate`perspective(1000px) rotateX(${srx}deg) rotateY(${sry}deg)`;
    const glareBg = useMotionTemplate`radial-gradient(circle at ${gx}% ${gy}%, var(--foreground), transparent 50%)`;

    return (
        <motion.div
            ref={ref}
            onMouseMove={onMove}
            onMouseLeave={onLeave}
            style={{ transform, transformStyle: 'preserve-3d' }}
            className={cn('relative overflow-hidden rounded-2xl will-change-transform', className)}>
            {children}
            {glare && enabled ? (
                <motion.div aria-hidden style={{ background: glareBg }} className="pointer-events-none absolute inset-0 opacity-15" />
            ) : null}
        </motion.div>
    );
}
