// beUI registry · agent-progress · https://beui.dev/r/agent-progress.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { type ReactNode, useEffect, useState } from 'react';
import { EASE_IN_OUT } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

const GRID_CELLS = [
    { id: 'top-left', delay: 0 },
    { id: 'top-center', delay: 0.14 },
    { id: 'top-right', delay: 0.28 },
    { id: 'middle-left', delay: 0.42 },
    { id: 'middle-center', delay: 0.56 },
    { id: 'middle-right', delay: 0.7 },
    { id: 'bottom-left', delay: 0.84 },
    { id: 'bottom-center', delay: 0.98 },
    { id: 'bottom-right', delay: 1.12 },
];

export interface AgentProgressProps {
    /** Optional replacement for the animated grid glyph. */
    indicator?: ReactNode;
    /** Verb describing the agent's current activity. */
    label?: string;
    /** Optional animated label; label remains the accessible activity name. */
    labelContent?: ReactNode;
    /** Controlled elapsed time in seconds. */
    elapsedSeconds?: number;
    /** Starting time for the internal timer, in seconds. */
    initialSeconds?: number;
    /** Whether the internal timer should advance. Ignored when elapsedSeconds is provided. */
    running?: boolean;
    className?: string;
}

function formatElapsed(totalSeconds: number) {
    const safeSeconds = Math.max(0, totalSeconds);
    const minutes = Math.floor(safeSeconds / 60);
    const seconds = (safeSeconds % 60).toFixed(1);
    return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

export function AgentProgress({
    indicator,
    label,
    labelContent,
    elapsedSeconds,
    initialSeconds = 0,
    running = true,
    className,
}: AgentProgressProps) {
    const { t } = useTranslation();
    const reduce = useReducedMotion() ?? false;
    const resolvedLabel = label ?? t('beui.agentProgress.label');
    const [internalSeconds, setInternalSeconds] = useState(initialSeconds);

    useEffect(() => {
        if (elapsedSeconds !== undefined || !running) return;

        const startedAt = performance.now() - initialSeconds * 1000;
        const timer = window.setInterval(() => {
            setInternalSeconds((performance.now() - startedAt) / 1000);
        }, 100);

        return () => window.clearInterval(timer);
    }, [elapsedSeconds, initialSeconds, running]);

    const elapsed = elapsedSeconds ?? internalSeconds;

    return (
        <span
            role="status"
            aria-label={resolvedLabel}
            className={cn('inline-flex items-center gap-3 font-mono text-sm text-muted-foreground', className)}>
            {indicator ? (
                <span aria-hidden="true" className="inline-flex shrink-0">
                    {indicator}
                </span>
            ) : (
                <span aria-hidden="true" className="grid size-5 shrink-0 grid-cols-3 gap-[2px]">
                    {GRID_CELLS.map(({ id, delay }) => (
                        <motion.span
                            key={id}
                            className="rounded-[1px] bg-current"
                            animate={
                                reduce
                                    ? { opacity: [0.35, 0.8, 0.35] }
                                    : {
                                          opacity: [0.28, 1, 0.28],
                                          scale: [0.72, 1, 0.72],
                                      }
                            }
                            transition={{
                                duration: 1.55,
                                ease: EASE_IN_OUT,
                                repeat: Infinity,
                                delay,
                            }}
                        />
                    ))}
                </span>
            )}
            <span className="font-sans font-medium">{labelContent ?? resolvedLabel}</span>
            <span aria-hidden="true" className="tabular-nums text-muted-foreground/70">
                {formatElapsed(elapsed)}
            </span>
        </span>
    );
}
