import type { ReactNode } from 'react';
import type { ThinkingLevel } from '~/service/model/model.model.ts';
import { cn } from '@/shared/lib/cn';

const solidColors: Partial<Record<ThinkingLevel, string>> = {
    none: 'text-[#737982] dark:text-[#bbc1ca]',
    low: 'text-[#737982] dark:text-[#bbc1ca]',
    medium: 'text-[#737982] dark:text-[#bbc1ca]',
    high: 'text-[#339cff]',
};

const gradients: Partial<Record<ThinkingLevel, string>> = {
    xHigh: 'tft-gold',
    max: 'tft-red',
    ultra: 'tft-diamond',
};

const sliderClasses: Partial<Record<ThinkingLevel, string>> = {
    none: 'thinking-slider-neutral',
    low: 'thinking-slider-neutral',
    medium: 'thinking-slider-neutral',
    high: 'thinking-slider-high',
    xHigh: 'thinking-slider-gold',
    max: 'thinking-slider-red',
    ultra: 'thinking-slider-ultra',
};

export function thinkingLevelGradient(level: ThinkingLevel) {
    return gradients[level];
}

export function thinkingLevelSliderClass(level: ThinkingLevel) {
    return sliderClasses[level] ?? 'thinking-slider-neutral';
}

export function thinkingLevelTextClass(level: ThinkingLevel) {
    const gradient = thinkingLevelGradient(level);
    return gradient ?? solidColors[level] ?? 'text-foreground';
}

export function ThinkingLevelLabel({ level, children, className }: { level: ThinkingLevel; children: ReactNode; className?: string }) {
    return (
        <span
            data-thinking-level={level}
            className={cn(
                'font-600',
                thinkingLevelTextClass(level),
                className,
            )}>
            {children}
        </span>
    );
}
