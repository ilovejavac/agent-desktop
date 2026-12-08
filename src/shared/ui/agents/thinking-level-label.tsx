import type { ReactNode } from 'react';
import type { ThinkingLevel } from '~/service/model/model.model.ts';
import { cn } from '@/shared/lib/cn';

export function ThinkingLevelLabel({ level, children, className }: { level: ThinkingLevel; children: ReactNode; className?: string }) {
    if (level === 'max') {
        return (
            <span
                data-thinking-level={level}
                className={cn('bg-gradient-to-r from-[#d99000] via-[#f4b52f] to-[#e66b22] bg-clip-text font-600 text-transparent', className)}>
                {children}
            </span>
        );
    }

    if (level === 'ultra') {
        return (
            <span
                data-thinking-level={level}
                className={cn('bg-gradient-to-r from-[#505bff] via-[#c77cff] to-[#7544f8] bg-clip-text font-600 text-transparent', className)}>
                {children}
            </span>
        );
    }

    return (
        <span data-thinking-level={level} className={className}>
            {children}
        </span>
    );
}
