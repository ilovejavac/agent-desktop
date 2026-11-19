// beUI registry · registry:components/motion/not-found/stacked.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_PANEL } from '@/lib/ease.ts';
import { useHoverCapable } from '@/lib/hooks/use-hover-capable.ts';
import {
    NOT_FOUND_DEFAULTS,
    NotFoundActions,
    type NotFoundProps,
    NotFoundStage,
    useNotFoundMessages
} from '@/shared/ui/motion/not-found/shared.tsx';

const CARD = 'absolute inset-0 rounded-3xl border border-border bg-card shadow-sm';

export function NotFoundStacked({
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
    const reduce = useReducedMotion();
    const canHover = useHoverCapable();
    const interactive = !reduce && canHover;

    return (
        <NotFoundStage className={className}>
            <motion.div initial="rest" animate="rest" whileHover={interactive ? 'hover' : undefined} className="relative h-44 w-64">
                <motion.div
                    aria-hidden
                    variants={{ rest: { rotate: 0, x: 0, y: 0 }, hover: { rotate: -9, x: -28, y: 8 } }}
                    transition={SPRING_PANEL}
                    className={CARD}
                />
                <motion.div
                    aria-hidden
                    variants={{ rest: { rotate: 0, x: 0, y: 0 }, hover: { rotate: 9, x: 28, y: 8 } }}
                    transition={SPRING_PANEL}
                    className={CARD}
                />
                <motion.div
                    variants={{ rest: { y: 0 }, hover: { y: -6 } }}
                    transition={SPRING_PANEL}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-3xl border border-border bg-card shadow-md">
                    <h1 className="select-none font-bold leading-none tracking-tighter text-foreground [font-size:clamp(3.5rem,9vw,5rem)]">
                        {code}
                    </h1>
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('stackedCaption')}</span>
                </motion.div>
            </motion.div>

            <div className="flex flex-col items-center gap-2">
                <p className="text-lg font-semibold text-foreground">{title ?? t('title')}</p>
                <p className="max-w-sm text-sm text-muted-foreground">{description ?? t('description')}</p>
            </div>

            <NotFoundActions homeHref={homeHref} homeLabel={homeLabel} browseHref={browseHref} browseLabel={browseLabel} labels={labels} />
        </NotFoundStage>
    );
}
