import type { Ref } from 'react';

export function ChatSkillChip({ name, ref }: { name: string; ref?: Ref<HTMLSpanElement> }) {
    return (
        <span
            ref={ref}
            data-slot="chat-skill-reference"
            className="mx-1 inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-1.5 align-baseline text-xs leading-5 text-foreground">
            <span className="i-hugeicons-package shrink-0" aria-hidden="true" />
            <span data-slot="chat-skill-name" className="truncate">{name}</span>
        </span>
    );
}
