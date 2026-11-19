// beUI registry · animated-number · https://beui.dev/r/animated-number.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { animate, useInView, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { EASE_OUT } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

export interface AnimatedNumberProps {
    value: number;
    duration?: number;
    format?: (n: number) => string;
    className?: string;
    startOnView?: boolean;
}

export function AnimatedNumber({
    value,
    duration = 1.2,
    format = (n) => Math.round(n).toLocaleString(),
    className,
    startOnView = true,
}: AnimatedNumberProps) {
    const ref = useRef<HTMLSpanElement>(null);
    const inView = useInView(ref, { once: true, amount: 0.6 });
    const reduce = useReducedMotion();
    const [display, setDisplay] = useState(0);
    const fromRef = useRef(0);

    useEffect(() => {
        if (startOnView && !inView) return;
        if (reduce) {
            fromRef.current = value;
            setDisplay(value);
            return;
        }
        const controls = animate(fromRef.current, value, {
            duration,
            ease: EASE_OUT,
            onUpdate: (v) => setDisplay(v),
        });
        fromRef.current = value;
        return () => controls.stop();
    }, [value, duration, inView, startOnView, reduce]);

    return (
        <span ref={ref} className={cn('tabular-nums', className)}>
            {format(display)}
        </span>
    );
}
