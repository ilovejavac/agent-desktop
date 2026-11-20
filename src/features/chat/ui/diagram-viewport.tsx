import { useMemo } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { TransformComponent, TransformWrapper, useControls, useTransformComponent } from 'react-zoom-pan-pinch';

function DiagramControls() {
    const { t } = useTranslation();
    const { zoomIn, zoomOut, fitToView } = useControls();
    const scale = useTransformComponent(({ state }) => state.scale);
    const reduced = useReducedMotion();
    const duration = reduced ? 0 : 150;
    const button =
        'grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';
    return (
        <div className="mb-2 flex items-center justify-end gap-1" role="group" aria-label={t('chat.mermaid.controls')}>
            <button
                type="button"
                data-action="zoom-out"
                className={button}
                disabled={scale <= 0.05}
                aria-label={t('chat.mermaid.zoomOut')}
                title={t('chat.mermaid.zoomOut')}
                onClick={() => {
                    void zoomOut(0.25, duration);
                }}>
                <Minus size={16} />
            </button>
            <span className="w-12 text-center text-xs tabular-nums text-muted-foreground">{Math.round(scale * 100)}%</span>
            <button
                type="button"
                data-action="zoom-in"
                className={button}
                disabled={scale >= 8}
                aria-label={t('chat.mermaid.zoomIn')}
                title={t('chat.mermaid.zoomIn')}
                onClick={() => {
                    void zoomIn(0.25, duration);
                }}>
                <Plus size={16} />
            </button>
            <button
                type="button"
                data-action="reset"
                className={button}
                aria-label={t('chat.mermaid.reset')}
                title={t('chat.mermaid.reset')}
                onClick={() => {
                    void fitToView({ animationTime: duration });
                }}>
                <RotateCcw size={16} />
            </button>
        </div>
    );
}

export function DiagramViewport({ svg }: { svg: string }) {
    const { t } = useTranslation();
    const reduced = useReducedMotion();
    const size = useMemo(() => {
        const values = svg
            .match(/viewBox="([^"]+)"/)?.[1]
            .trim()
            .split(/[\s,]+/)
            .map(Number);
        return values?.length === 4 && values.every(Number.isFinite) && values[2] > 0 && values[3] > 0
            ? { width: values[2], height: values[3] }
            : { width: 800, height: 400 };
    }, [svg]);
    return (
        <TransformWrapper
            minScale={0.05}
            maxScale={8}
            limitToBounds={false}
            fitOnInit
            centerOnInit
            smooth={false}
            autoAlignment={{ disabled: true }}
            wheel={{ activationKeys: (keys) => keys.includes('Control') || keys.includes('Meta') }}
            trackPadPanning={{ disabled: true }}
            panning={{ velocityDisabled: !!reduced }}
            velocityAnimation={{ disabled: !!reduced }}
            keyboard={{ disabled: false, animationTime: reduced ? 0 : 150 }}
            doubleClick={{ mode: 'toggle', animationTime: reduced ? 0 : 150 }}>
            <DiagramControls />
            <TransformComponent
                wrapperStyle={{ width: '100%', height: 'clamp(240px, 45vh, 480px)' }}
                wrapperProps={
                    {
                        'data-slot': 'diagram-viewport',
                        role: 'region',
                        tabIndex: 0,
                        'aria-label': t('chat.mermaid.viewport'),
                        title: t('chat.mermaid.hint'),
                        className:
                            'cursor-grab rounded-lg bg-background active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    } as React.HTMLAttributes<HTMLDivElement>
                }
                contentProps={{ 'data-slot': 'diagram-content' } as React.HTMLAttributes<HTMLDivElement>}>
                <div role="img" aria-label={t('chat.mermaid.diagram')} style={size} dangerouslySetInnerHTML={{ __html: svg }} />
            </TransformComponent>
            <p className="mt-2 text-xs text-muted-foreground">{t('chat.mermaid.hint')}</p>
        </TransformWrapper>
    );
}
