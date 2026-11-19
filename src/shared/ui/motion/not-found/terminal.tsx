// beUI registry · registry:components/motion/not-found/terminal.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { TextReveal } from '@/shared/ui/motion/text-reveal.tsx';
import {
    NOT_FOUND_DEFAULTS,
    NotFoundActions,
    type NotFoundProps,
    NotFoundStage,
    useNotFoundMessages
} from '@/shared/ui/motion/not-found/shared.tsx';

const TYPE_SPRING = { stiffness: 320, damping: 30, mass: 0.6 };

export function NotFoundTerminal({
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
            <div className="w-full max-w-md overflow-hidden rounded-xl border border-border bg-neutral-950 text-left shadow-lg">
                <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
                    <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
                    <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
                    <span className="h-3 w-3 rounded-full bg-[#28c840]" />
                    <span className="ml-2 text-xs text-white/40">~/beui</span>
                </div>
                <div className="space-y-1.5 p-4 font-mono text-sm leading-relaxed">
                    <TextReveal
                        as="p"
                        split="char"
                        stagger={0.018}
                        blur={6}
                        yOffset={0}
                        spring={TYPE_SPRING}
                        className="text-white/80"
                        text="$ cd /page"
                    />
                    <TextReveal
                        as="p"
                        split="char"
                        stagger={0.012}
                        delay={0.45}
                        blur={6}
                        yOffset={0}
                        spring={TYPE_SPRING}
                        className="text-[#ff5f57]"
                        text={t('terminalError')}
                    />
                    <p className="flex items-center text-white/80">
                        <TextReveal
                            as="span"
                            split="char"
                            stagger={0.018}
                            delay={1.1}
                            blur={6}
                            yOffset={0}
                            spring={TYPE_SPRING}
                            text={`$ status ${code}`}
                        />
                        <span className="ml-1 inline-block h-[1.1em] w-[0.55ch] translate-y-[0.12em] bg-white/80 motion-safe:animate-pulse" />
                    </p>
                </div>
            </div>

            <div className="flex flex-col items-center gap-2">
                <p className="text-lg font-semibold text-foreground">{title ?? t('title')}</p>
                <p className="max-w-sm text-sm text-muted-foreground">{description ?? t('description')}</p>
            </div>

            <NotFoundActions homeHref={homeHref} homeLabel={homeLabel} browseHref={browseHref} browseLabel={browseLabel} labels={labels} />
        </NotFoundStage>
    );
}
