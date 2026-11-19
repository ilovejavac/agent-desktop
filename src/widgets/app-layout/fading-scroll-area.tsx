import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

const HIDE_DELAY_MS = 650;
const MIN_THUMB_HEIGHT = 24;

type Thumb = { top: number; height: number; scrollable: boolean };
type Drag = { pointerId: number; startY: number; startScrollTop: number };

export function FadingScrollArea({ children }: { children: ReactNode }) {
    const scrollRef = useRef<HTMLElement>(null);
    const trackRef = useRef<HTMLDivElement>(null);
    const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const drag = useRef<Drag | null>(null);
    const [visible, setVisible] = useState(false);
    const [thumb, setThumb] = useState<Thumb>({ top: 0, height: 0, scrollable: false });

    const updateThumb = useCallback(() => {
        const scrollArea = scrollRef.current;
        const track = trackRef.current;
        if (!scrollArea || !track) return;

        const maxScroll = scrollArea.scrollHeight - scrollArea.clientHeight;
        const trackHeight = track.clientHeight;
        if (maxScroll <= 1 || trackHeight <= 0) {
            setThumb((previous) => (previous.scrollable ? { top: 0, height: 0, scrollable: false } : previous));
            return;
        }

        const height = Math.min(trackHeight, Math.max(MIN_THUMB_HEIGHT, (trackHeight * scrollArea.clientHeight) / scrollArea.scrollHeight));
        const top = ((trackHeight - height) * scrollArea.scrollTop) / maxScroll;
        setThumb((previous) =>
            previous.top === top && previous.height === height && previous.scrollable ? previous : { top, height, scrollable: true },
        );
    }, []);

    const showTemporarily = useCallback(() => {
        setVisible(true);
        if (hideTimer.current) clearTimeout(hideTimer.current);
        hideTimer.current = setTimeout(() => {
            if (!drag.current) setVisible(false);
            hideTimer.current = null;
        }, HIDE_DELAY_MS);
    }, []);

    useEffect(() => {
        const scrollArea = scrollRef.current;
        if (!scrollArea) return;
        const resizeObserver = new ResizeObserver(updateThumb);
        resizeObserver.observe(scrollArea);
        updateThumb();
        return () => {
            resizeObserver.disconnect();
            if (hideTimer.current) clearTimeout(hideTimer.current);
        };
    }, [updateThumb]);

    return (
        <div className={`relative mb-2 mr-2 min-w-0 flex-1 overflow-hidden rounded-xl bg-white shadow ${window.waliIpc ? 'mt-0' : 'mt-2'}`}>
            <section
                ref={scrollRef}
                className="h-full overflow-y-auto overscroll-y-none px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                tabIndex={0}
                onScroll={() => {
                    updateThumb();
                    showTemporarily();
                }}>
                {children}
            </section>
            <div
                ref={trackRef}
                className={`absolute top-0.5 right-0.5 bottom-0.5 w-2 touch-none transition-opacity duration-300 ease-out ${visible && thumb.scrollable ? 'opacity-100' : 'opacity-0'}`}
                aria-hidden="true"
                onPointerEnter={() => {
                    updateThumb();
                    showTemporarily();
                }}
                onPointerDown={(event) => {
                    const scrollArea = scrollRef.current;
                    const track = trackRef.current;
                    if (!scrollArea || !track || !thumb.scrollable) return;
                    event.preventDefault();
                    const pointerY = event.clientY - track.getBoundingClientRect().top;
                    if (pointerY < thumb.top || pointerY > thumb.top + thumb.height) {
                        const maxThumbTop = track.clientHeight - thumb.height;
                        const nextTop = Math.max(0, Math.min(maxThumbTop, pointerY - thumb.height / 2));
                        scrollArea.scrollTop = (nextTop / maxThumbTop) * (scrollArea.scrollHeight - scrollArea.clientHeight);
                    }
                    drag.current = {
                        pointerId: event.pointerId,
                        startY: event.clientY,
                        startScrollTop: scrollArea.scrollTop,
                    };
                    event.currentTarget.setPointerCapture(event.pointerId);
                    showTemporarily();
                }}
                onPointerMove={(event) => {
                    const activeDrag = drag.current;
                    const scrollArea = scrollRef.current;
                    const track = trackRef.current;
                    if (!activeDrag || activeDrag.pointerId !== event.pointerId || !scrollArea || !track) return;
                    const maxScroll = scrollArea.scrollHeight - scrollArea.clientHeight;
                    const maxThumbTop = track.clientHeight - thumb.height;
                    if (maxThumbTop > 0) {
                        scrollArea.scrollTop = activeDrag.startScrollTop + ((event.clientY - activeDrag.startY) * maxScroll) / maxThumbTop;
                    }
                }}
                onPointerUp={(event) => {
                    if (drag.current?.pointerId !== event.pointerId) return;
                    drag.current = null;
                    event.currentTarget.releasePointerCapture(event.pointerId);
                    showTemporarily();
                }}
                onPointerCancel={() => {
                    drag.current = null;
                    showTemporarily();
                }}>
                {thumb.scrollable && (
                    <div
                        className="ml-auto mr-px w-1 rounded-full bg-black/10"
                        style={{ height: thumb.height, transform: `translateY(${thumb.top}px)` }}
                    />
                )}
            </div>
        </div>
    );
}
