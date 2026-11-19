let nextId = 0;
let queue: Promise<unknown> = Promise.resolve();

/** Mermaid uses shared configuration; serialize renders so themes and temporary DOM cannot race. */
export function renderMermaid(code: string, dark: boolean): Promise<string> {
    const rendering = queue.then(async () => {
        const { default: mermaid } = await import('mermaid');
        mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            suppressErrorRendering: true,
            theme: dark ? 'dark' : 'default',
            htmlLabels: false,
            flowchart: { htmlLabels: false },
            maxTextSize: 40_000,
            maxEdges: 500,
        });
        const container = document.createElement('div');
        container.dataset.slot = 'mermaid-staging';
        Object.assign(container.style, { position: 'fixed', left: '-10000px', top: '0', width: '1200px', visibility: 'hidden' });
        document.body.append(container);
        try {
            const { svg } = await mermaid.render(`chat-mermaid-${++nextId}`, code, container);
            return svg;
        } finally {
            container.remove();
        }
    });
    queue = rendering.catch(() => {});
    return rendering;
}
