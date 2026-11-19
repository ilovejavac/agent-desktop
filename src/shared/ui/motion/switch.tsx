// beUI registry · switch · https://beui.dev/r/switch.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { animate, motion, MotionConfig, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils.ts';

// Heavy, deliberate thumb — high mass keeps the travel weighty without wobble.
const THUMB_SPRING = { type: 'spring', stiffness: 800, damping: 80, mass: 4 } as const;

export interface SwitchProps {
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    disabled?: boolean;
    label?: string;
    ariaLabel?: string;
    className?: string;
}

export function Switch({ checked, onCheckedChange, disabled, label, ariaLabel, className }: SwitchProps) {
    const id = useId();
    const thumbRef = useRef<HTMLDivElement>(null);
    const reduce = useReducedMotion();
    const [isPressed, setIsPressed] = useState(false);

    // Disabled shake feedback when pressed.
    useEffect(() => {
        if (!thumbRef.current || reduce) return;
        if (disabled && isPressed) {
            animate(thumbRef.current, { x: [0, -2, 2, -1, 0] }, { delay: 0.2, duration: 0.6 });
        }
    }, [disabled, isPressed, reduce]);

    const squish = !disabled && isPressed && !reduce;

    return (
        <MotionConfig transition={reduce ? { duration: 0 } : THUMB_SPRING}>
            <span className={cn('inline-flex items-center gap-3', className)}>
                <motion.button
                    id={id}
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={ariaLabel}
                    disabled={disabled}
                    onClick={() => !disabled && onCheckedChange(!checked)}
                    onPointerDown={() => setIsPressed(true)}
                    onPointerUp={() => setIsPressed(false)}
                    onPointerLeave={() => setIsPressed(false)}
                    initial={false}
                    data-state={checked ? 'checked' : 'unchecked'}
                    className={cn(
                        'group peer inline-flex h-7 w-12 shrink-0 cursor-pointer items-center px-1 rounded-full outline-none transition-colors duration-200',
                        'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                        'disabled:cursor-not-allowed disabled:opacity-60',
                        checked ? 'justify-end bg-primary' : 'justify-start bg-muted-foreground/60',
                    )}>
                    <motion.div
                        ref={thumbRef}
                        layout
                        animate={{ scale: squish ? 0.9 : 1 }}
                        className="pointer-events-none block h-5 w-5 rounded-full bg-background shadow-md">
                        {/* Stretch toward the destination while active. */}
                        <div className={cn('size-5', squish && (checked ? 'ml-1' : 'mr-1'))} />
                    </motion.div>
                </motion.button>
                {label ? (
                    <label htmlFor={id} className="cursor-pointer text-sm text-foreground">
                        {label}
                    </label>
                ) : null}
            </span>
        </MotionConfig>
    );
}
