import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { capturePointer, releasePointer, TOUCH_GESTURE_CLASS } from '@/lib/touch.ts';

export interface ContextWindowSliderProps {
    ariaLabel: string;
    value: number;
    min: number;
    max: number;
    presets: readonly number[];
    formatValueText: (value: number) => string;
    onValueChange: (value: number) => void;
}

/**
 * Preset-marked slider for the context window. It follows beUI RangeSlider's
 * geometry, including the end rule: when the value reaches the maximum the fill
 * is painted full width. Without it the fill stops at the inset handle and
 * leaves a small unfilled sliver on the right.
 */
export function ContextWindowSlider({ ariaLabel, value, min, max, presets, formatValueText, onValueChange }: ContextWindowSliderProps) {
    const trackRef = useRef<HTMLDivElement>(null);
    const sliderRef = useRef<HTMLButtonElement>(null);
    const drag = useRef<{ id: number; left: number; offset: number; x: number } | null>(null);
    const [width, setWidth] = useState(292);
    const handleStart = 8;
    const handleEnd = Math.max(handleStart, width - 12);
    const safeMax = Math.max(min, max);
    const range = safeMax - min;
    const current = Math.min(safeMax, Math.max(min, value));
    const percent = range > 0 ? (current - min) / range : 0;
    const handleX = handleStart + percent * (handleEnd - handleStart);
    const atMax = range > 0 && current >= safeMax;
    const markers = range > 0 ? presets.filter((preset) => preset >= min && preset <= max) : [];

    useLayoutEffect(() => {
        const track = trackRef.current;
        if (!track) return;
        const measure = () => {
            const next = track.getBoundingClientRect().width;
            if (next > 0) setWidth(next);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(track);
        return () => observer.disconnect();
    }, []);

    const valueAt = (x: number) => {
        if (range <= 0) return min;
        const raw = min + ((x - handleStart) / (handleEnd - handleStart)) * range;
        return Math.min(safeMax, Math.max(min, Math.round(raw / 1_000) * 1_000));
    };

    const finishDrag = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean) => {
        const active = drag.current;
        if (!active || active.id !== event.pointerId) return;
        drag.current = null;
        if (commit) {
            const x = event.type === 'pointerup' ? event.clientX - active.left - active.offset : active.x;
            onValueChange(valueAt(Math.min(handleEnd, Math.max(handleStart, x))));
        }
        releasePointer(event.currentTarget, event.pointerId);
    };

    return (
        <div
            ref={trackRef}
            onPointerDown={(event) => {
                if (event.button !== 0 || drag.current || range <= 0) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const pointerX = event.clientX - rect.left;
                const offset = Math.abs(pointerX - handleX) <= 12 ? pointerX - handleX : 0;
                drag.current = { id: event.pointerId, left: rect.left, offset, x: handleX };
                event.preventDefault();
                capturePointer(event.currentTarget, event.pointerId);
                sliderRef.current?.focus({ preventScroll: true });
                const x = Math.min(handleEnd, Math.max(handleStart, pointerX - offset));
                drag.current.x = x;
                onValueChange(valueAt(x));
            }}
            onPointerMove={(event) => {
                const active = drag.current;
                if (!active || active.id !== event.pointerId) return;
                const x = Math.min(handleEnd, Math.max(handleStart, event.clientX - active.left - active.offset));
                active.x = x;
                onValueChange(valueAt(x));
            }}
            onPointerUp={(event) => finishDrag(event, true)}
            onPointerCancel={(event) => finishDrag(event, true)}
            onLostPointerCapture={(event) => finishDrag(event, true)}
            className={`relative h-10 w-full touch-none select-none overflow-hidden rounded-lg bg-muted ${TOUCH_GESTURE_CLASS} ${range <= 0 ? 'cursor-not-allowed opacity-60' : 'cursor-grab active:cursor-grabbing'}`}>
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-[2px] inset-y-0 overflow-hidden rounded-lg">
                <div className="absolute inset-y-0 left-0 rounded-lg bg-foreground/15" style={{ width: atMax ? width : handleX + 2 }} />
            </div>
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-foreground">
                <span className="absolute inset-y-0" style={{ left: handleStart, right: width - handleEnd }}>
                    {markers.map((preset) => (
                        <span
                            key={preset}
                            className="absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/25"
                            style={{ left: `${((preset - min) / (safeMax - min)) * 100}%` }}
                        />
                    ))}
                </span>
            </div>
            <span
                aria-hidden="true"
                className="pointer-events-none absolute top-2 h-6 w-1 -translate-x-1/2 rounded-full bg-foreground"
                style={{ left: handleX }}
            />
            <button
                ref={sliderRef}
                type="button"
                role="slider"
                tabIndex={range > 0 ? 0 : -1}
                aria-label={ariaLabel}
                aria-valuemin={min}
                aria-valuemax={safeMax}
                aria-valuenow={current}
                aria-valuetext={formatValueText(current)}
                aria-disabled={range <= 0 || undefined}
                onKeyDown={(event) => {
                    if (range <= 0) return;
                    const next = {
                        ArrowRight: current + 1_000,
                        ArrowUp: current + 1_000,
                        ArrowLeft: current - 1_000,
                        ArrowDown: current - 1_000,
                        PageUp: current + 10_000,
                        PageDown: current - 10_000,
                        Home: min,
                        End: safeMax,
                    }[event.key];
                    if (next !== undefined) {
                        event.preventDefault();
                        onValueChange(Math.min(safeMax, Math.max(min, next)));
                    }
                }}
                className="absolute inset-0 cursor-inherit rounded-lg border-0 outline-none focus-visible:ring-2 focus-visible:ring-foreground/25"
            />
        </div>
    );
}
