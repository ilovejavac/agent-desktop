// beUI registry · range-slider-wave · https://beui.dev/r/range-slider-wave.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { motion, useReducedMotion } from 'motion/react';
import { useMemo } from 'react';

import { type SliderOptions, useSlider } from '@/lib/hooks/use-slider.ts';
import { TOUCH_GESTURE_CLASS } from '@/lib/touch.ts';
import { cn } from '@/lib/utils.ts';

// Per-bar spring: soft enough that the crest wobbles as it travels.
const SPRING_BAR = { type: 'spring', stiffness: 420, damping: 20, mass: 0.5 } as const;
/** Bar count that reads as a wave without turning into a stripe pattern. */
const BARS = 32;
/** Width of the crest in bars — bigger spreads the bell wider. */
const SPREAD = 2.6;

export interface WaveSliderProps extends SliderOptions {
    /** Number of bars drawn across the track. */
    bars?: number;
    className?: string;
}

/**
 * Equalizer slider: bars rise into a crest around the handle position and fall
 * back as it passes, so the value reads as a travelling wave. Bars up to the
 * value are filled, the rest stay muted.
 */
export function WaveSlider({ bars = BARS, className, ...options }: WaveSliderProps) {
    const reduce = useReducedMotion();
    const { percent, dragging, trackProps, sliderProps } = useSlider(options);

    // Keys only change when the bar count does — the list never reorders.
    const keys = useMemo(() => Array.from({ length: bars }, (_, i) => `bar-${i}`), [bars]);

    const head = (percent / 100) * (bars - 1);
    const lanes = keys.map((key, i) => {
        const distance = Math.abs(i - head);
        return {
            key,
            distance,
            // Gaussian crest centred on the handle.
            crest: Math.exp(-(distance ** 2) / (2 * SPREAD ** 2)),
            filled: i <= Math.round(head),
        };
    });

    return (
        <div
            {...trackProps}
            className={cn(
                'relative flex h-20 w-full touch-none items-center justify-between gap-1',
                TOUCH_GESTURE_CLASS,
                options.disabled ? 'pointer-events-none opacity-50' : 'cursor-grab active:cursor-grabbing',
                className,
            )}>
            {lanes.map((lane) => (
                <motion.span
                    key={lane.key}
                    className={cn(
                        'h-14 flex-1 origin-center rounded-full',
                        // /45 keeps the unfilled track above the 3:1 non-text contrast
                        // floor in both themes (measured 4.16 dark / 3.13 light)
                        lane.filled ? 'bg-foreground' : 'bg-foreground/45',
                    )}
                    animate={{
                        scaleY: reduce ? 0.4 : 0.22 + lane.crest * (dragging ? 0.78 : 0.6),
                    }}
                    transition={reduce ? { duration: 0 } : { ...SPRING_BAR, delay: Math.min(lane.distance * 0.012, 0.12) }}
                />
            ))}

            <button
                type="button"
                {...sliderProps}
                className="absolute inset-0 touch-none rounded-xl outline-none ring-foreground/30 focus-visible:ring-4"
            />
        </div>
    );
}
