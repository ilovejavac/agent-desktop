// beUI registry · digit-swap · https://beui.dev/r/digit-swap.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { EASE_OUT } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

export type DigitSwapDirection = 'up' | 'down';

export interface DigitSwapProps {
    /** Numeric or masked value rendered in fixed character slots. */
    value: string | number;
    /** Replays every glyph when the value itself contains unchanged characters. */
    animationKey?: string | number;
    /** Direction the next glyph enters from. */
    direction?: DigitSwapDirection;
    /** Per-glyph transition duration in seconds. */
    duration?: number;
    /** Delay in seconds between neighboring glyphs. */
    stagger?: number;
    /** Number of final characters that receive `suffixClassName`. */
    suffixLength?: number;
    className?: string;
    glyphClassName?: string;
    suffixClassName?: string;
}

type GlyphMotionContext = {
    direction: DigitSwapDirection;
    reduceMotion: boolean;
};

const GLYPH_VARIANTS = {
    enter: ({ direction, reduceMotion }: GlyphMotionContext) => ({
        opacity: 0,
        transform: reduceMotion ? 'none' : `translateY(${direction === 'up' ? '45%' : '-45%'})`,
    }),
    visible: {
        opacity: 1,
        transform: 'translateY(0%)',
    },
    exit: ({ direction, reduceMotion }: GlyphMotionContext) => ({
        opacity: 0,
        transform: reduceMotion ? 'none' : `translateY(${direction === 'up' ? '-45%' : '45%'})`,
    }),
};

/**
 * Fixed-slot digits and mask glyphs that roll when their value changes.
 *
 * Each slot holds an invisible in-flow copy of its character, so the slot has
 * a real text baseline (it lines up with neighbouring text) and punctuation
 * keeps its natural width. Digits use a fixed 1ch slot so rolls never jitter.
 * Slots clip with `clip-path`, which, unlike `overflow: hidden`, leaves the
 * baseline alone.
 */
export function DigitSwap({
    value,
    animationKey,
    direction = 'up',
    duration = 0.18,
    stagger = 0.006,
    suffixLength = 0,
    className,
    glyphClassName,
    suffixClassName,
}: DigitSwapProps) {
    const reduceMotion = useReducedMotion() ?? false;
    const text = String(value);
    const suffixStart = Math.max(0, text.length - Math.max(0, suffixLength));
    const motionContext: GlyphMotionContext = { direction, reduceMotion };
    const glyphs = Array.from(text, (character, position) => ({
        character,
        id: `glyph-${position}`,
        position,
    }));

    return (
        <span data-slot="digit-swap" data-direction={direction} className={cn('inline-flex items-baseline whitespace-nowrap', className)}>
            <span className="sr-only">{text}</span>
            <span aria-hidden="true" className="inline-flex items-baseline">
                {glyphs.map(({ character, id, position }) => {
                    if (character === ' ') {
                        return <span key={id} className="inline-block w-[0.7ch]" />;
                    }

                    const glyphKey = animationKey === undefined ? `${id}-${character}` : `${id}-${character}-${animationKey}`;

                    return (
                        <span
                            key={id}
                            data-slot="digit-swap-glyph"
                            className={cn(
                                'relative inline-block h-[1.1em] shrink-0 leading-[1.1em] [clip-path:inset(0)]',
                                /\d/.test(character) && 'w-[1ch] text-center',
                            )}>
                            <span className="invisible">{character}</span>
                            <AnimatePresence initial={false} custom={motionContext}>
                                <motion.span
                                    key={glyphKey}
                                    custom={motionContext}
                                    variants={GLYPH_VARIANTS}
                                    initial="enter"
                                    animate="visible"
                                    exit="exit"
                                    transition={{
                                        duration: reduceMotion ? Math.min(duration, 0.12) : duration,
                                        delay: reduceMotion ? 0 : position * stagger,
                                        ease: EASE_OUT,
                                    }}
                                    className={cn(
                                        'absolute inset-0 flex items-center justify-center leading-none',
                                        glyphClassName,
                                        position >= suffixStart ? suffixClassName : undefined,
                                    )}>
                                    {character}
                                </motion.span>
                            </AnimatePresence>
                        </span>
                    );
                })}
            </span>
        </span>
    );
}
