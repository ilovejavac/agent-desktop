import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ChatMarkdown } from '../../src/features/chat/ui/chat-markdown.tsx';
import { renderMermaid } from '../../src/features/chat/model/mermaid.ts';
import { resources } from '../../src/shared/lib/i18n/messages.ts';

function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
async function until(predicate: () => boolean): Promise<void> {
    const deadline = performance.now() + 15_000;
    while (!predicate()) {
        if (performance.now() > deadline) throw new Error(`Timed out waiting for diagram state: ${JSON.stringify({ stack: new Error().stack, transform: document.querySelector<HTMLElement>('[data-slot="diagram-content"]')?.style.transform })}`);
        await new Promise(resolve => setTimeout(resolve, 20));
    }
}

export async function run(): Promise<string[]> {
    await i18next.use(initReactI18next).init({ lng: 'zh-CN', resources, interpolation: { escapeValue: false } });
    const checks: string[] = [];
    const flow = await renderMermaid('flowchart LR\n A[开始] --> B[结束]', false);
    assert(flow.includes('<svg') && flow.includes('开始') && flow.includes('结束'), 'Flowchart SVG labels missing');
    checks.push('flowchart renders Chinese labels');
    const sequence = await renderMermaid('sequenceDiagram\n participant A as 用户\n participant B as 服务\n A->>B: 请求\n B-->>A: 响应', false);
    assert(sequence.includes('<svg') && sequence.includes('请求') && sequence.includes('响应'), 'Sequence SVG labels missing');
    checks.push('sequence diagram renders Chinese messages');

    const invalid = await renderMermaid('flowchart LR\n A[', false).then(() => false, () => true);
    assert(invalid, 'Malformed diagram must reject');
    assert(!document.querySelector('[data-slot="mermaid-staging"]'), 'Temporary DOM leaked on failure');
    const concurrent = await Promise.all([
        renderMermaid('flowchart LR\n A --> B', false),
        renderMermaid('flowchart LR\n C --> D', true),
    ]);
    assert(concurrent.every(svg => svg.includes('<svg')), 'Render queue failed after error');
    const ids = concurrent.map(svg => new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement.id);
    assert(ids[0] !== ids[1], 'Concurrent diagrams reused ids');
    checks.push('errors clean up DOM and do not block later concurrent diagrams');

    const untrusted = await renderMermaid('flowchart LR\n A["<img src=x onerror=alert(1)>"]\n click A "javascript:alert(1)"', false);
    const parsed = new DOMParser().parseFromString(untrusted, 'image/svg+xml');
    assert(!parsed.querySelector('script, image, img, [onerror], [onclick]'), 'Untrusted labels created active content');
    assert([...parsed.querySelectorAll('a')].every(a => !a.getAttribute('href') && !a.getAttribute('xlink:href')), 'Untrusted click directive created navigation');
    checks.push('diagram labels and click directives cannot inject active content');

    const root = createRoot(document.getElementById('root')!);
    const show = (code: string, streaming = false) => flushSync(() => root.render(<ChatMarkdown text={code} streaming={streaming} />));
    show('```mermaid\nflowchart LR\n A[开始] --> B[结束]\n```');
    await until(() => !!document.querySelector('[data-state="ready"] [role="img"] svg'));
    assert(document.querySelector('details') && !document.querySelector('details')!.open, 'Successful diagram should keep source collapsed');
    checks.push('chat Markdown renders the SVG with expandable source');

    const viewport = document.querySelector<HTMLElement>('[data-slot="diagram-viewport"]');
    assert(viewport, 'Interactive viewport missing');
    const content = () => document.querySelector<HTMLElement>('[data-slot="diagram-content"]')!;
    const transform = () => content().style.transform;
    const before = transform();
    document.querySelector<HTMLButtonElement>('[data-action="zoom-in"]')!.click();
    await until(() => transform() !== before);
    await new Promise(resolve => setTimeout(resolve, 250));
    const zoomed = transform();
    document.querySelector<HTMLButtonElement>('[data-action="zoom-out"]')!.click();
    await until(() => transform() !== zoomed);
    await new Promise(resolve => setTimeout(resolve, 250));
    checks.push('zoom in and out buttons update diagram scale');

    const priorPan = transform();
    viewport.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: 150, clientY: 150 }));
    window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, cancelable: true, buttons: 1, clientX: 220, clientY: 180 }));
    window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 220, clientY: 180 }));
    await until(() => transform() !== priorPan);
    checks.push('mouse drag pans the diagram');

    const pageWheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 80 });
    viewport.dispatchEvent(pageWheel);
    assert(!pageWheel.defaultPrevented, 'Ordinary scroll must remain available to the page');
    const wheelBefore = transform();
    viewport.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -80, clientX: 200, clientY: 150 }));
    await until(() => transform() !== wheelBefore);
    checks.push('Ctrl wheel zooms while ordinary wheel preserves page scrolling');
    document.querySelector<HTMLButtonElement>('[data-action="reset"]')!.click();
    const graph = document.querySelector<HTMLElement>('[role="img"]')!;
    await until(() => {
        const bounds = graph.getBoundingClientRect();
        return bounds.width <= viewport.clientWidth + 1 && bounds.height <= viewport.clientHeight + 1;
    });
    checks.push('reset fits the full diagram into its viewport');

    const keyboardBefore = transform();
    viewport.focus();
    viewport.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await until(() => transform() !== keyboardBefore);
    await new Promise(resolve => setTimeout(resolve, 250));
    checks.push('focused diagram supports keyboard panning');

    const touch = (identifier: number, x: number, y: number) => new Touch({ identifier, target: viewport, clientX: x, clientY: y, pageX: x, pageY: y });
    const touches = [touch(1, 150, 150), touch(2, 250, 150)];
    const pinchBefore = transform();
    viewport.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches, targetTouches: touches }));
    const moved = [touch(1, 100, 150), touch(2, 300, 150)];
    viewport.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: moved, targetTouches: moved }));
    viewport.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], changedTouches: moved }));
    await until(() => transform() !== pinchBefore);
    checks.push('two touch points pinch to zoom');

    show('```mermaid\nflowchart LR\n A[\n```');
    await until(() => !!document.querySelector('[data-slot="mermaid-diagram"][data-state="error"]'));
    assert(document.querySelector('details')!.open, 'Invalid diagram source should be expanded');
    checks.push('invalid diagram keeps source visible');
    show('```mermaid\nflowchart LR\n A -->', true);
    assert(!document.querySelector('[data-slot="mermaid-diagram"]'), 'Partial source rendered prematurely');
    show('```mermaid\nsequenceDiagram\n Alice->>Bob: Hello\n```', true);
    await until(() => !!document.querySelector('[data-state="ready"] [role="img"] svg'));
    checks.push('closing a streamed fence switches source to a rendered diagram');
    const light = document.querySelector('[role="img"]')!.innerHTML;
    document.documentElement.classList.add('dark');
    await until(() => !!document.querySelector('[data-state="ready"] [role="img"]') && document.querySelector('[role="img"]')!.innerHTML !== light);
    checks.push('theme changes redraw the diagram');
    document.documentElement.classList.remove('dark');
    await until(() => !!document.querySelector('[data-state="ready"] [role="img"]'));
    return checks;
}
