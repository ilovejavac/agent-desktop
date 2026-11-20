import { useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { pickReasoningTextVariant, ReasoningPhrase, type ReasoningTextVariant } from '@/shared/ui/agents/loading-states/reasoning-text.tsx';

export function ChatSessionTitle({ title }: { title: string }) {
    const reduce = useReducedMotion() ?? false;
    const [frame, setFrame] = useState<{ title: string; variant?: ReasoningTextVariant }>({ title });
    if (frame.title !== title) setFrame({ title, variant: reduce ? undefined : pickReasoningTextVariant(frame.variant) });

    if (reduce || !frame.variant) return <span className="block truncate">{title}</span>;
    return (
        <>
            <span className="sr-only">{title}</span>
            <span
                aria-hidden="true"
                data-title-transition={frame.variant}
                className="grid min-h-[1lh] grid-cols-[minmax(0,1fr)] overflow-hidden">
                <ReasoningPhrase
                    text={title}
                    variant={frame.variant}
                    animateInitial
                    reduce={false}
                    className="block w-full min-w-0 truncate"
                />
            </span>
        </>
    );
}
