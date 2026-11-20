// beUI registry · text-scramble · https://beui.dev/r/text-scramble.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { useReducedMotion } from 'motion/react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils.ts';

const DEFAULT_GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&@$?/';

export interface TextScrambleProps {
    /** Final text revealed by the scramble animation. */
    text: string;
    /** Maximum animation duration in milliseconds. */
    duration?: number;
    /** Characters sampled while unresolved positions are scrambling. */
    glyphs?: string;
    animateInitial?: boolean;
    className?: string;
    style?: CSSProperties;
}

/** Character scramble that resolves to `text` and respects reduced motion. */
export function TextScramble({ text, duration, glyphs = DEFAULT_GLYPHS, animateInitial = false, className, style }: TextScrambleProps) {
    const reduce = useReducedMotion() ?? false;
    const [display, setDisplay] = useState(animateInitial && !reduce ? '' : text);
    const mounted = useRef(false);

    useEffect(() => {
        if (!mounted.current) {
            mounted.current = true;
            if (!animateInitial) return;
        }

        if (reduce || !glyphs) {
            setDisplay(text);
            return;
        }

        const characters = text.split('');
        const startedAt = performance.now();
        const animationDuration = duration ?? Math.min(760, Math.max(420, characters.length * 32));
        let frame = 0;
        let lastUpdate = 0;

        const animate = (now: number) => {
            if (now - lastUpdate >= 40) {
                lastUpdate = now;
                const progress = Math.min((now - startedAt) / animationDuration, 1);
                const settled = Math.floor(progress * characters.length);
                setDisplay(
                    characters
                        .map((character, index) => {
                            if (index < settled || character === ' ') return character;
                            return glyphs[Math.floor(Math.random() * glyphs.length)];
                        })
                        .join(''),
                );
            }

            if (now - startedAt < animationDuration) {
                frame = requestAnimationFrame(animate);
            } else {
                setDisplay(text);
            }
        };

        frame = requestAnimationFrame(animate);
        return () => cancelAnimationFrame(frame);
    }, [animateInitial, duration, glyphs, reduce, text]);

    return (
        <span className={cn('inline-block whitespace-pre', className)} style={style}>
            <span className="sr-only">{text}</span>
            <span aria-hidden="true">{reduce ? text : display}</span>
        </span>
    );
}
