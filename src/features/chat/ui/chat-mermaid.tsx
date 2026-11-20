import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CodeBlock } from '@/shared/ui/agents/code-block.tsx';
import { renderMermaid } from '../model/mermaid.ts';
import { DiagramViewport } from './diagram-viewport.tsx';

export function ChatMermaid({ code }: { code: string }) {
    const { t } = useTranslation();
    const [dark, setDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
    const [result, setResult] = useState<{ code: string; dark: boolean; svg?: string; error?: boolean }>();
    useEffect(() => {
        const root = document.documentElement;
        const update = () => setDark(root.classList.contains('dark'));
        const observer = new MutationObserver(update);
        observer.observe(root, { attributes: true, attributeFilter: ['class'] });
        update();
        return () => observer.disconnect();
    }, []);
    useEffect(() => {
        let active = true;
        void renderMermaid(code, dark).then(
            (svg) => {
                if (active) setResult({ code, dark, svg });
            },
            () => {
                if (active) setResult({ code, dark, error: true });
            },
        );
        return () => {
            active = false;
        };
    }, [code, dark]);
    const current = result?.code === code && result.dark === dark ? result : undefined;
    return (
        <div
            data-slot="mermaid-diagram"
            data-state={current?.error ? 'error' : current?.svg ? 'ready' : 'loading'}
            className="my-3 min-w-0 rounded-xl border border-border p-3">
            {current?.svg ? (
                <DiagramViewport key={`${code}:${dark}`} svg={current.svg} />
            ) : (
                <p role="status" className="text-sm text-muted-foreground">
                    {t(current?.error ? 'chat.mermaid.error' : 'chat.mermaid.loading')}
                </p>
            )}
            <details open={!!current?.error} className="mt-2">
                <summary className="cursor-pointer rounded-sm text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {t('chat.mermaid.source')}
                </summary>
                <CodeBlock code={code} language="mermaid" className="mt-2" />
            </details>
        </div>
    );
}
