// beUI registry · registry:components/motion/not-found/magnetic.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { Magnetic } from '@/shared/ui/motion/magnetic.tsx';
import { cn } from '@/lib/utils.ts';
import {
    NOT_FOUND_DEFAULTS,
    NotFoundActions,
    type NotFoundProps,
    NotFoundStage,
    useNotFoundMessages
} from '@/shared/ui/motion/not-found/shared.tsx';

export function NotFoundMagnetic({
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
    const chars = code.split('');

    return (
        <NotFoundStage className={className}>
            <h1
                aria-label={code}
                className="flex select-none items-center justify-center font-bold leading-none tracking-tighter text-foreground [font-size:clamp(5rem,18vw,12rem)]">
                {chars.map((ch, i) => (
                    <Magnetic
                        // biome-ignore lint/suspicious/noArrayIndexKey: fixed positional glyphs
                        key={i}
                        strength={0.6}
                        className={cn(i > 0 && '-ml-2')}>
                        <span aria-hidden className="inline-block px-1 tabular-nums">
                            {ch}
                        </span>
                    </Magnetic>
                ))}
            </h1>

            <div className="flex flex-col items-center gap-2">
                <p className="text-lg font-semibold text-foreground">{title ?? t('title')}</p>
                <p className="max-w-sm text-sm text-muted-foreground">{description ?? t('description')}</p>
            </div>

            <NotFoundActions homeHref={homeHref} homeLabel={homeLabel} browseHref={browseHref} browseLabel={browseLabel} labels={labels} />
        </NotFoundStage>
    );
}
