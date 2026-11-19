// beUI registry · registry:components/motion/magnetic.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { type ReactNode, useRef } from 'react';
import { SPRING_MOUSE } from '@/lib/ease.ts';
import { useHoverCapable } from '@/lib/hooks/use-hover-capable.ts';
import { cn } from '@/lib/utils.ts';

export interface MagneticProps {
    children: ReactNode;
    strength?: number;
    className?: string;
}

export function Magnetic({ children, strength = 0.35, className }: MagneticProps) {
    const ref = useRef<HTMLDivElement>(null);
    const reduce = useReducedMotion();
    const canHover = useHoverCapable();
    // Decorative cursor-follow: skip on touch (phantom hover) and reduced motion.
    const enabled = !reduce && canHover;
    const x = useMotionValue(0);
    const y = useMotionValue(0);
    const sx = useSpring(x, SPRING_MOUSE);
    const sy = useSpring(y, SPRING_MOUSE);

    const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
        const el = ref.current;
        if (!el || !enabled) return;
        const rect = el.getBoundingClientRect();
        x.set((e.clientX - rect.left - rect.width / 2) * strength);
        y.set((e.clientY - rect.top - rect.height / 2) * strength);
    };

    const onLeave = () => {
        x.set(0);
        y.set(0);
    };

    return (
        <motion.div
            ref={ref}
            onMouseMove={onMove}
            onMouseLeave={onLeave}
            style={{ x: sx, y: sy }}
            className={cn('inline-block', className)}>
            {children}
        </motion.div>
    );
}
