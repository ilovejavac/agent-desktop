// beUI registry · registry:components/motion/not-found/glitch.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import {
    NOT_FOUND_DEFAULTS,
    NotFoundActions,
    type NotFoundProps,
    NotFoundStage,
    useNotFoundMessages
} from '@/shared/ui/motion/not-found/shared.tsx';

const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&@$?/\\';
const SCRAMBLE_MS = 700;
const TICK_MS = 45;

/**
 * Renders the code, scrambling each character on mount before it settles.
 * SSR and the first paint show the real code, so the scramble is a pure
 * client-side enhancement and reduced-motion users see the code immediately.
 */
function Scramble({ text }: { text: string }) {
    const reduce = useReducedMotion();
    const [display, setDisplay] = useState(text);

    useEffect(() => {
        if (reduce) {
            setDisplay(text);
            return;
        }
        const chars = text.split('');
        const start = performance.now();
        let raf = 0;
        let last = 0;

        const loop = (now: number) => {
            if (now - last >= TICK_MS) {
                last = now;
                const progress = Math.min((now - start) / SCRAMBLE_MS, 1);
                const settled = Math.floor(progress * chars.length);
                setDisplay(
                    chars.map((ch, i) => (i < settled || ch === ' ' ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join(''),
                );
            }
            if (now - start < SCRAMBLE_MS) {
                raf = requestAnimationFrame(loop);
            } else {
                setDisplay(text);
            }
        };
        raf = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(raf);
    }, [text, reduce]);

    return <span className="tabular-nums">{display}</span>;
}

export function NotFoundGlitch({
    className,
    code = NOT_FOUND_DEFAULTS.code,
    title,
    description,
    homeHref,
    homeLabel,
    browseHref,
    browseLabel,
    labels,
}: NotFoundProps) {
    const t = useNotFoundMessages(labels);
    return (
        <NotFoundStage className={className}>
            <div className="group relative select-none font-mono font-bold leading-none tracking-tighter text-foreground [font-size:clamp(5rem,18vw,11rem)]">
                {/* Chromatic ghost layers, nudged apart on hover. */}
                <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 text-[#ff0040] opacity-0 mix-blend-screen transition-[transform,opacity] duration-150 ease-out group-hover:translate-x-[3px] group-hover:opacity-70 motion-reduce:hidden">
                    <Scramble text={code} />
                </span>
                <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 text-[#00e5ff] opacity-0 mix-blend-screen transition-[transform,opacity] duration-150 ease-out group-hover:-translate-x-[3px] group-hover:opacity-70 motion-reduce:hidden">
                    <Scramble text={code} />
                </span>
                <h1 className="relative">
                    <Scramble text={code} />
                </h1>
            </div>

            <div className="flex flex-col items-center gap-2">
                <p className="text-lg font-semibold text-foreground">{title ?? t('title')}</p>
                <p className="max-w-sm text-sm text-muted-foreground">{description ?? t('description')}</p>
            </div>

            <NotFoundActions homeHref={homeHref} homeLabel={homeLabel} browseHref={browseHref} browseLabel={browseLabel} labels={labels} />
        </NotFoundStage>
    );
}
