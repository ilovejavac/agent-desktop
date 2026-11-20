// beUI registry · reasoning-text · https://beui.dev/r/reasoning-text.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import type { TFunction } from 'i18next';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader } from '@/shared/ui/motion/loader.tsx';
import { TextScramble } from '@/shared/ui/motion/text-scramble.tsx';
import { EASE_OUT, SPRING_SWAP } from '@/lib/ease.ts';
import { TEXT_SHIMMER_CLASS_NAME, TEXT_SHIMMER_KEYFRAMES, textShimmerStyle } from '@/lib/text-shimmer.ts';
import { cn } from '@/lib/utils.ts';
import { pickNextReasoningIndex } from './reasoning-rotation.ts';

/** 默认短语来自语言包（用 returnObjects 取数组，而不是把它拼成一句话）。 */
function defaultPhrases(t: TFunction): string[] {
    const value = t('beui.reasoningText.phrases', { returnObjects: true });
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === 'string');
}

const CASCADE_STAGGER = 0.025;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export type ReasoningTextVariant = 'cascade' | 'swap' | 'scramble';
const RANDOM_VARIANTS: ReasoningTextVariant[] = ['cascade', 'swap', 'scramble'];
type ReasoningFrame = { key: string; index: number; variant: ReasoningTextVariant };

export function pickReasoningTextVariant(previous?: ReasoningTextVariant): ReasoningTextVariant {
    return RANDOM_VARIANTS[pickNextReasoningIndex(RANDOM_VARIANTS.length, previous && RANDOM_VARIANTS.indexOf(previous))];
}

export interface ReasoningTextProps {
    /** Phrases cycled through while the agent works. */
    phrases?: string[];
    /** Animation used when the active phrase changes. */
    variant?: ReasoningTextVariant | 'random';
    /** Pick a random phrase at each change without consecutive repeats. */
    shuffle?: boolean;
    /** Milliseconds each phrase remains visible. */
    interval?: number;
    /** Seconds taken for one shimmer pass. */
    shimmerDuration?: number;
    /** Optional leading visual. Defaults to a terminal-style ASCII loader. */
    indicator?: ReactNode;
    className?: string;
}

type PhraseProps = {
    text: string;
    reduce: boolean;
    shimmerDuration?: number;
    animateInitial: boolean;
    className?: string;
};

function CascadePhrase({ text, reduce, shimmerDuration, animateInitial, className }: PhraseProps) {
    const shimmer = shimmerDuration !== undefined;
    const characters = Array.from(graphemes.segment(text), ({ segment }) => segment);
    const stagger = shimmer ? CASCADE_STAGGER : Math.min(CASCADE_STAGGER, 0.4 / characters.length);

    if (reduce) {
        return (
            <span
                className={cn('col-start-1 row-start-1 inline-block justify-self-start whitespace-pre', shimmer && TEXT_SHIMMER_CLASS_NAME, className)}
                style={shimmer ? textShimmerStyle(shimmerDuration) : undefined}>
                {text}
            </span>
        );
    }

    return (
        <AnimatePresence initial={animateInitial}>
            <motion.span
                key={text}
                className={cn('col-start-1 row-start-1 inline-block justify-self-start whitespace-pre', className)}
                initial="initial"
                animate="animate"
                exit="exit">
                {characters.map((character, characterIndex) => (
                    <motion.span
                        // biome-ignore lint/suspicious/noArrayIndexKey: position is the stable cascade slot identity.
                        key={characterIndex}
                        custom={characterIndex * stagger}
                        variants={{
                            initial: { opacity: 0, y: '100%' },
                            animate: (delay: number) => ({
                                opacity: 1,
                                y: '0%',
                                transition: { ...SPRING_SWAP, delay },
                            }),
                            exit: (delay: number) => ({
                                opacity: 0,
                                y: '-100%',
                                transition: {
                                    duration: 0.14,
                                    ease: EASE_OUT,
                                    delay: delay * 0.45,
                                },
                            }),
                        }}
                        className={cn('inline-block whitespace-pre will-change-[opacity,transform]', shimmer && TEXT_SHIMMER_CLASS_NAME)}
                        style={shimmer ? textShimmerStyle(shimmerDuration) : undefined}>
                        {character}
                    </motion.span>
                ))}
            </motion.span>
        </AnimatePresence>
    );
}

function SwapPhrase({ text, reduce, shimmerDuration, animateInitial, className }: PhraseProps) {
    return (
        <AnimatePresence initial={animateInitial}>
            <motion.span
                key={text}
                className={cn(
                    'col-start-1 row-start-1 inline-block justify-self-start whitespace-nowrap will-change-[opacity,transform]',
                    shimmerDuration !== undefined && TEXT_SHIMMER_CLASS_NAME,
                    className,
                )}
                style={shimmerDuration !== undefined ? textShimmerStyle(shimmerDuration) : undefined}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 3 }}
                animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: -3 }}
                transition={{
                    duration: reduce ? 0.12 : 0.2,
                    ease: EASE_OUT,
                }}>
                {text}
            </motion.span>
        </AnimatePresence>
    );
}

export function ReasoningPhrase({ variant, ...props }: PhraseProps & { variant: ReasoningTextVariant }) {
    if (variant === 'cascade') return <CascadePhrase {...props} />;
    if (variant === 'swap') return <SwapPhrase {...props} />;
    const { text, shimmerDuration, animateInitial, className } = props;
    return (
        <TextScramble
            text={text}
            animateInitial={shimmerDuration === undefined && animateInitial}
            className={cn(
                'col-start-1 row-start-1 justify-self-start tabular-nums',
                shimmerDuration !== undefined && TEXT_SHIMMER_CLASS_NAME,
                className,
            )}
            style={shimmerDuration !== undefined ? textShimmerStyle(shimmerDuration) : undefined}
        />
    );
}

export function ReasoningText({
    phrases,
    variant = 'cascade',
    shuffle = false,
    interval = 1800,
    shimmerDuration = 2.2,
    indicator,
    className,
}: ReasoningTextProps) {
    const { t } = useTranslation();
    const reduce = useReducedMotion() ?? false;
    const statusId = useId();
    const safePhrases = phrases?.length ? phrases : defaultPhrases(t).length ? defaultPhrases(t) : [t('beui.reasoningText.label')];
    // Compare contents rather than array identity: streaming deltas must not reset
    // the phrase timer. A different event phase selects its own phrases immediately.
    const phraseKey = JSON.stringify([safePhrases, variant, shuffle]);
    const nextFrame = (previous?: ReasoningFrame): ReasoningFrame => ({
        key: phraseKey,
        index: shuffle
            ? pickNextReasoningIndex(safePhrases.length, previous?.key === phraseKey ? previous.index : undefined)
            : previous?.key === phraseKey
              ? (previous.index + 1) % safePhrases.length
              : 0,
        variant: variant === 'random' ? pickReasoningTextVariant(previous?.variant) : variant,
    });
    const [frame, setFrame] = useState<ReasoningFrame>(() => nextFrame());
    if (frame.key !== phraseKey) setFrame(nextFrame(frame));
    const phrase = safePhrases[frame.index % safePhrases.length];
    const longestPhrase = safePhrases.reduce((longest, current) => (current.length > longest.length ? current : longest));

    useEffect(() => {
        if (safePhrases.length < 2 && variant !== 'random') return;

        const timer = window.setInterval(
            () => {
                setFrame((current) => nextFrame(current));
            },
            Math.max(600, interval),
        );

        return () => window.clearInterval(timer);
    }, [interval, phraseKey]);

    return (
        <>
            <style>{TEXT_SHIMMER_KEYFRAMES}</style>
            <span
                role="status"
                aria-live="polite"
                aria-labelledby={statusId}
                className={cn('inline-flex items-center gap-2 text-sm font-medium text-muted-foreground', className)}>
                <span aria-hidden="true" className="inline-flex size-3 shrink-0 items-center justify-center">
                    {indicator ?? <Loader variant="ascii-line" size={14} speed={0.8} label={t('beui.reasoningText.label')} />}
                </span>

                <span aria-hidden="true" className="grid overflow-hidden text-left">
                    <span className="invisible col-start-1 row-start-1 whitespace-nowrap">{longestPhrase}…</span>
                    <ReasoningPhrase
                        text={`${phrase}…`}
                        variant={frame.variant}
                        reduce={reduce}
                        shimmerDuration={shimmerDuration}
                        animateInitial={variant === 'random'}
                    />
                </span>

                <span id={statusId} className="sr-only">
                    {phrase}
                </span>
            </span>
        </>
    );
}
