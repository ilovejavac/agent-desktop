// beUI registry · registry:components/agents/agent-disclosure.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { type HTMLMotionProps, motion, useReducedMotion } from 'motion/react';
import type { CSSProperties } from 'react';
import { EASE_OUT } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

export interface AgentDisclosureProps extends Omit<HTMLMotionProps<'div'>, 'animate' | 'initial'> {
    open: boolean;
    openHeight?: CSSProperties['height'];
    /** Opt into a gradual height change when folding long execution output. */
    animateHeight?: boolean;
}

/** Shared reveal, with an optional gradual height change for long output. */
export function AgentDisclosure({
    open,
    openHeight = 'auto',
    animateHeight = false,
    className,
    style,
    transition,
    ...props
}: AgentDisclosureProps) {
    const reduce = useReducedMotion() ?? false;

    return (
        <motion.div
            {...props}
            aria-hidden={!open}
            inert={!open}
            initial={false}
            animate={
                reduce
                    ? { opacity: open ? 1 : 0, ...(animateHeight ? { height: open ? openHeight : 0 } : {}) }
                    : {
                          opacity: open ? 1 : 0,
                          clipPath: open ? 'inset(0 0 0% 0)' : 'inset(0 0 100% 0)',
                          y: open ? 0 : -4,
                          ...(animateHeight ? { height: open ? openHeight : 0 } : {}),
                      }
            }
            transition={
                transition ?? {
                    duration: reduce ? 0 : animateHeight ? 0.28 : open ? 0.22 : 0.14,
                    ease: EASE_OUT,
                }
            }
            className={cn('overflow-hidden', className)}
            style={{
                ...style,
                ...(!animateHeight ? { height: open ? openHeight : 0 } : {}),
                pointerEvents: open ? undefined : 'none',
                transformOrigin: 'top',
            }}
        />
    );
}
