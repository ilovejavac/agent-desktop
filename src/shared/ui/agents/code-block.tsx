// beUI registry · code-block · https://beui.dev/r/code-block.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { Check, Copy, FileCode2, LoaderCircle } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type AgentCodeLanguage, AgentCodeLine, useAgentCodeTokens } from '@/shared/ui/agents/agent-code.tsx';
import { SPRING_PRESS } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

export type CodeBlockStatus = 'streaming' | 'complete';

export interface CodeBlockProps {
    code: string;
    language?: AgentCodeLanguage;
    filename?: ReactNode;
    status?: CodeBlockStatus;
    showLineNumbers?: boolean;
    highlightLines?: number[];
    maxHeight?: number;
    wrap?: boolean;
    copyable?: boolean;
    onCopy?: () => void | Promise<void>;
    className?: string;
}

export function CodeBlock({
    code,
    language = 'typescript',
    filename,
    status = 'complete',
    showLineNumbers = true,
    highlightLines = [],
    maxHeight = 280,
    wrap = false,
    copyable = true,
    onCopy,
    className,
}: CodeBlockProps) {
    const { t } = useTranslation();
    const reduce = useReducedMotion() ?? false;
    const viewportRef = useRef<HTMLDivElement>(null);
    const copyTimer = useRef<number | undefined>(undefined);
    const [copied, setCopied] = useState(false);
    const streaming = status === 'streaming';
    const tokens = useAgentCodeTokens(code, language);
    const highlighted = useMemo(() => new Set(highlightLines), [highlightLines]);
    let offset = 0;
    const lines = code.split('\n').map((content) => {
        const line = { content, offset };
        offset += content.length + 1;
        return line;
    });

    useEffect(
        () => () => {
            if (copyTimer.current) window.clearTimeout(copyTimer.current);
        },
        [],
    );

    useLayoutEffect(() => {
        const viewport = viewportRef.current;
        if (!viewport || !streaming) return;

        const frame = requestAnimationFrame(() => {
            if (viewport.scrollHeight <= viewport.clientHeight) return;
            if (typeof viewport.scrollTo === 'function') {
                viewport.scrollTo({
                    top: viewport.scrollHeight,
                    behavior: reduce ? 'auto' : 'smooth',
                });
            } else {
                viewport.scrollTop = viewport.scrollHeight;
            }
        });
        return () => cancelAnimationFrame(frame);
    });

    const handleCopy = useCallback(async () => {
        if (onCopy) await onCopy();
        else await navigator.clipboard?.writeText(code);

        setCopied(true);
        if (copyTimer.current) window.clearTimeout(copyTimer.current);
        copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
    }, [code, onCopy]);

    return (
        <div data-state={status} aria-busy={streaming} className={cn('w-full overflow-hidden rounded-2xl bg-muted/80 text-sm', className)}>
            <div className="flex h-10 items-center gap-2.5 px-3">
                <FileCode2 aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground/70" />
                {filename ? <span className="min-w-0 truncate font-mono text-xs text-foreground/80">{filename}</span> : null}
                <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground/55">{language}</span>
                <span
                    className={cn(
                        'ml-auto inline-flex shrink-0 items-center gap-1 text-[10px] font-medium',
                        streaming ? 'text-blue-600 dark:text-blue-400' : 'text-emerald-600 dark:text-emerald-400',
                    )}>
                    {streaming ? <LoaderCircle className={cn('size-3', !reduce && 'animate-spin')} /> : <Check className="size-3" />}
                    {streaming ? t('beui.codeBlock.writing') : t('beui.codeBlock.ready')}
                </span>
                {copyable || onCopy ? (
                    <motion.button
                        type="button"
                        aria-label={copied ? t('beui.codeBlock.copied') : t('beui.codeBlock.copy')}
                        title={copied ? t('beui.codeBlock.copied') : t('beui.codeBlock.copy')}
                        onClick={handleCopy}
                        whileTap={reduce ? undefined : { scale: 0.9 }}
                        transition={SPRING_PRESS}
                        className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-background/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    </motion.button>
                ) : null}
            </div>

            <div
                ref={viewportRef}
                role={streaming ? 'log' : undefined}
                aria-live={streaming ? 'polite' : undefined}
                className="scrollbar-hide overflow-auto border-t border-foreground/[0.06] py-2"
                style={{ maxHeight }}>
                <pre className="m-0 min-w-max font-mono text-xs leading-5 text-foreground/85">
                    <code>
                        {lines.map((line, index) => {
                            const lineNumber = index + 1;
                            return (
                                <span
                                    key={line.offset}
                                    className={cn(
                                        'grid min-h-5',
                                        showLineNumbers ? 'grid-cols-[2.75rem_minmax(0,1fr)]' : 'grid-cols-1',
                                        highlighted.has(lineNumber) && 'bg-blue-500/[0.07]',
                                    )}>
                                    {showLineNumbers ? (
                                        <span className="select-none pr-3 text-right tabular-nums text-muted-foreground/35">
                                            {lineNumber}
                                        </span>
                                    ) : null}
                                    <AgentCodeLine
                                        code={line.content}
                                        tokens={tokens?.[index]}
                                        className={cn(
                                            'pr-4',
                                            showLineNumbers ? 'pl-1' : 'pl-4',
                                            wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre',
                                        )}
                                    />
                                </span>
                            );
                        })}
                    </code>
                </pre>
            </div>
        </div>
    );
}
