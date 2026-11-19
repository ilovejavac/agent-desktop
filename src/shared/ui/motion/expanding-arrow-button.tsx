// beUI registry · expanding-arrow-button · https://beui.dev/r/expanding-arrow-button.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { type HTMLMotionProps, motion, useReducedMotion } from 'motion/react';
import { type FocusEvent, forwardRef, type MouseEvent, type ReactNode, useState } from 'react';
import { EASE_OUT, SPRING_LAYOUT, SPRING_PRESS } from '@/lib/ease.ts';
import { useHoverCapable } from '@/lib/hooks/use-hover-capable.ts';
import { cn } from '@/lib/utils.ts';

export interface ExpandingArrowButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
    children: ReactNode;
    accentClassName?: string;
    labelClassName?: string;
}

const ARROW_OPACITY = [1, 0.78, 0.54, 0.32, 0.16] as const;

function DottedChevron({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 20 28" fill="none" aria-hidden="true" className={className}>
            <circle cx="4" cy="4" r="2" fill="currentColor" />
            <circle cx="10" cy="9" r="2" fill="currentColor" />
            <circle cx="16" cy="14" r="2" fill="currentColor" />
            <circle cx="10" cy="19" r="2" fill="currentColor" />
            <circle cx="4" cy="24" r="2" fill="currentColor" />
        </svg>
    );
}

export const ExpandingArrowButton = forwardRef<HTMLButtonElement, ExpandingArrowButtonProps>(function ExpandingArrowButton(
    { children, className, accentClassName, labelClassName, disabled, onMouseEnter, onMouseLeave, onFocus, onBlur, ...rest },
    ref,
) {
    const reduce = useReducedMotion();
    const canHover = useHoverCapable();
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const active = !disabled && ((canHover && hovered) || focused);
    const layoutTransition = reduce ? { duration: 0 } : SPRING_LAYOUT;

    const handleMouseEnter = (event: MouseEvent<HTMLButtonElement>) => {
        setHovered(true);
        onMouseEnter?.(event);
    };

    const handleMouseLeave = (event: MouseEvent<HTMLButtonElement>) => {
        setHovered(false);
        onMouseLeave?.(event);
    };

    const handleFocus = (event: FocusEvent<HTMLButtonElement>) => {
        setFocused(true);
        onFocus?.(event);
    };

    const handleBlur = (event: FocusEvent<HTMLButtonElement>) => {
        setFocused(false);
        onBlur?.(event);
    };

    return (
        <motion.button
            ref={ref}
            type="button"
            disabled={disabled}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onFocus={handleFocus}
            onBlur={handleBlur}
            whileTap={reduce || disabled ? undefined : { scale: 0.97 }}
            transition={SPRING_PRESS}
            className={cn(
                'relative inline-flex h-16 min-w-72 items-center overflow-hidden rounded-[22px] bg-neutral-950 p-1.5 text-white select-none',
                'outline-none focus-visible:ring-2 focus-visible:ring-lime-300 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                'disabled:pointer-events-none disabled:opacity-50',
                className,
            )}
            {...rest}>
            <motion.span
                layout="size"
                aria-hidden="true"
                transition={layoutTransition}
                style={{
                    width: active ? 'calc(100% - 12px)' : 52,
                    borderRadius: 16,
                }}
                className={cn('absolute inset-y-1.5 left-1.5 z-10 overflow-hidden bg-lime-300 text-neutral-950', accentClassName)}>
                <motion.span
                    animate={{ opacity: active ? 0 : 1 }}
                    transition={{ duration: reduce ? 0 : 0.1, ease: EASE_OUT }}
                    className="absolute inset-0 grid place-items-center">
                    <DottedChevron className="h-7 w-5" />
                </motion.span>

                <span className="absolute inset-0 flex items-center justify-around px-3">
                    {ARROW_OPACITY.map((opacity, index) => (
                        <motion.span
                            key={opacity}
                            animate={{
                                opacity: active ? 1 : 0,
                                transform: active && !reduce ? 'translateX(0px)' : 'translateX(-6px)',
                            }}
                            transition={{
                                duration: reduce ? 0 : 0.18,
                                delay: active && !reduce ? 0.04 + index * 0.025 : 0,
                                ease: EASE_OUT,
                            }}
                            style={{ color: `rgb(10 10 10 / ${opacity})` }}
                            className="inline-grid place-items-center">
                            <DottedChevron className="h-7 w-5" />
                        </motion.span>
                    ))}
                </span>
            </motion.span>

            <motion.span
                animate={{
                    opacity: active ? 0 : 1,
                    transform: active && !reduce ? 'translateX(6px)' : 'translateX(0px)',
                }}
                transition={{ duration: reduce ? 0 : 0.12, ease: EASE_OUT }}
                className={cn('relative z-0 ml-[76px] mr-5 whitespace-nowrap text-lg font-medium tracking-[-0.02em]', labelClassName)}>
                {children}
            </motion.span>
        </motion.button>
    );
});
