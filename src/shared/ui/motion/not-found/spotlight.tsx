// beUI registry · registry:components/motion/not-found/spotlight.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { motion, useMotionTemplate, useMotionValue, useReducedMotion } from 'motion/react';
import { useRef } from 'react';
import { useHoverCapable } from '@/lib/hooks/use-hover-capable.ts';
import { cn } from '@/lib/utils.ts';
import {
    NOT_FOUND_DEFAULTS,
    NotFoundActions,
    type NotFoundProps,
    NotFoundStage,
    useNotFoundMessages
} from '@/shared/ui/motion/not-found/shared.tsx';

export function NotFoundSpotlight({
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
    const ref = useRef<HTMLDivElement>(null);
    const reduce = useReducedMotion();
    const canHover = useHoverCapable();
    const enabled = !reduce && canHover;

    const mx = useMotionValue(50);
    const my = useMotionValue(50);
    const mask = useMotionTemplate`radial-gradient(220px circle at ${mx}% ${my}%, #000 25%, transparent 72%)`;

    const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
        const el = ref.current;
        if (!el || !enabled) return;
        const rect = el.getBoundingClientRect();
        mx.set(((e.clientX - rect.left) / rect.width) * 100);
        my.set(((e.clientY - rect.top) / rect.height) * 100);
    };

    return (
        <NotFoundStage className={className}>
            <motion.div
                ref={ref}
                onMouseMove={onMove}
                className="relative isolate flex aspect-[16/9] w-full max-w-xl items-center justify-center overflow-hidden rounded-3xl border border-border bg-neutral-950">
                {/* Dim base layer. */}
                <span
                    aria-hidden
                    className="select-none font-bold leading-none tracking-tighter text-white/10 [font-size:clamp(5rem,16vw,10rem)]">
                    {code}
                </span>
                {/* Bright layer, revealed only under the spotlight. */}
                <motion.h1
                    aria-label={code}
                    style={enabled ? { WebkitMaskImage: mask, maskImage: mask } : undefined}
                    className={cn(
                        'absolute select-none font-bold leading-none tracking-tighter text-white [font-size:clamp(5rem,16vw,10rem)]',
                        !enabled && 'text-white/90',
                    )}>
                    <span aria-hidden>{code}</span>
                </motion.h1>
            </motion.div>

            <div className="flex flex-col items-center gap-2">
                <p className="text-lg font-semibold text-foreground">{title ?? t('title')}</p>
                <p className="max-w-sm text-sm text-muted-foreground">{description ?? t('description')}</p>
            </div>

            <NotFoundActions homeHref={homeHref} homeLabel={homeLabel} browseHref={browseHref} browseLabel={browseLabel} labels={labels} />
        </NotFoundStage>
    );
}
