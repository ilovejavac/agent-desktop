// beUI registry · registry:components/motion/wallet-card/constants.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
import type { Transition, Variants } from 'motion/react';

// Trigger box grows into the full-width panel and back — one shared surface.
export const MORPH: Transition = { type: 'spring', duration: 0.5, bounce: 0.22 };

export const LIST: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: 0.035, delayChildren: 0.12 } },
};

export const ITEM: Variants = {
    hidden: { opacity: 0, y: -6, filter: 'blur(3px)' },
    show: { opacity: 1, y: 0, filter: 'blur(0px)' },
};

// Shared padding for the account trigger + panel header so the avatar/name stay
// put as the box morphs — the panel reads as the trigger itself growing open.
export const HEAD = 'flex items-center gap-2 px-2 py-1.5 text-left';
