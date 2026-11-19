// beUI registry · scroll-progress · https://beui.dev/r/scroll-progress.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { motion, type MotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';

import { useSmoothScroll } from '@/shared/ui/motion/smooth-scroll.tsx';
import { cn } from '@/lib/utils.ts'; // Soft follow so the indicator trails the scroll smoothly instead of snapping;

// Soft follow so the indicator trails the scroll smoothly instead of snapping;
// looser than the UI springs in lib/ease.ts on purpose.
const PROGRESS_SPRING = { stiffness: 120, damping: 30, mass: 0.6 };

type CommonProps = {
    /** Override the scroll source. Defaults to the page via useSmoothScroll. */
    progress?: MotionValue<number>;
    /** Spring-smooth the value. Disabled automatically under reduced motion. */
    spring?: boolean;
    className?: string;
};

export interface ScrollProgressBarProps extends CommonProps {
    variant?: 'bar';
    position?: 'top' | 'bottom';
    /** Bar thickness in px. */
    height?: number;
    /** Position the bar with `fixed` (page) or `absolute` (embedded). */
    fixed?: boolean;
}

export interface ScrollProgressCircleProps extends CommonProps {
    variant: 'circle';
    /** Diameter in px. */
    size?: number;
    /** Stroke width in px. */
    thickness?: number;
}

export type ScrollProgressProps = ScrollProgressBarProps | ScrollProgressCircleProps;

function useProgressValue(source: MotionValue<number> | undefined, spring: boolean) {
    const reduce = useReducedMotion();
    const fallback = useSmoothScroll().progress;
    const raw = source ?? fallback;
    const smoothed = useSpring(raw, PROGRESS_SPRING);
    return spring && !reduce ? smoothed : raw;
}

export function ScrollProgress(props: ScrollProgressProps) {
    if (props.variant === 'circle') return <ScrollProgressCircle {...props} />;
    return <ScrollProgressBar {...props} />;
}

function ScrollProgressBar({ progress, spring = true, position = 'top', height = 2, fixed = true, className }: ScrollProgressBarProps) {
    const value = useProgressValue(progress, spring);
    return (
        <motion.div
            aria-hidden
            style={{ height, scaleX: value }}
            className={cn(
                'left-0 right-0 z-50 origin-left bg-foreground',
                fixed ? 'fixed' : 'absolute',
                position === 'top' ? 'top-0' : 'bottom-0',
                className,
            )}
        />
    );
}

function ScrollProgressCircle({ progress, spring = true, size = 40, thickness = 3, className }: ScrollProgressCircleProps) {
    const value = useProgressValue(progress, spring);
    const radius = (size - thickness) / 2;
    const circumference = 2 * Math.PI * radius;
    const offset = useTransform(value, (v) => circumference * (1 - v));

    return (
        <svg
            aria-hidden="true"
            focusable="false"
            role="presentation"
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className={cn('text-foreground', className)}>
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={thickness} className="stroke-current opacity-15" />
            <motion.circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                strokeWidth={thickness}
                strokeLinecap="round"
                className="stroke-current"
                strokeDasharray={circumference}
                style={{ strokeDashoffset: offset }}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
        </svg>
    );
}
