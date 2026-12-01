import { createElement, Fragment, type ReactNode, type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react';
import MarkdownIt, { type MarkdownToken } from 'markdown-it';
import { tex } from '@mdit/plugin-tex';
import katex from 'katex';
import { CodeBlock } from '@/shared/ui/agents/code-block.tsx';
import { ChatMermaid } from './chat-mermaid.tsx';

const markdown = new MarkdownIt({ html: false, breaks: true, linkify: true });
markdown.use(tex, { delimiters: 'all', render: () => '' });

const MAX_FADING_CHUNKS = 12;
const MAX_FADING_CHARACTERS = 16;
const MAX_STAGGER_MS = 64;
const MAX_BURST_GROUPS = 16;
const MIN_BURST_GROUP_SIZE = 4;
const BURST_REVEAL_MS = 30;
const BURST_GROUP_FADE_MS = 12;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function canAnimateText() {
    return !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function BurstChunk({ text, burst }: { text: string; burst: number }) {
    const groups = useMemo(() => {
        const groups: string[] = [];
        const segments = graphemes.segment(text);
        const groupSize = Math.max(MIN_BURST_GROUP_SIZE, Math.ceil(text.length / MAX_BURST_GROUPS));
        let start = 0;
        while (start < text.length) {
            const last = segments.containing(start + groupSize - 1);
            const end = last ? last.index + last.segment.length : text.length;
            groups.push(text.slice(start, end));
            start = end;
        }
        return groups;
    }, [text]);

    return (
        <span data-stream-burst={burst}>
            {groups.map((group, index) => (
                <span key={index}>{group}</span>
            ))}
        </span>
    );
}

function FadingChunk({ text, nextRevealAt }: { text: string; nextRevealAt: RefObject<number> }) {
    const ref = useRef<HTMLSpanElement>(null);
    const characters = useMemo(() => Array.from(graphemes.segment(text)).slice(-MAX_FADING_CHARACTERS), [text]);

    useLayoutEffect(() => {
        const chunk = ref.current;
        if (!chunk || !canAnimateText()) return;
        const now = performance.now();
        const previousRevealAt = nextRevealAt.current;
        const firstDelay = Math.max(0, previousRevealAt - now);
        const step = Math.min(16, (MAX_STAGGER_MS - firstDelay) / characters.length);
        const end = now + firstDelay + step * characters.length;
        nextRevealAt.current = end;

        const animations = Array.from(chunk.children, (character, index) =>
            character.animate([{ opacity: 0.08 }, { opacity: 1 }], {
                delay: firstDelay + step * index,
                duration: 160,
                easing: 'ease-out',
                fill: 'backwards',
            }),
        );
        return () => {
            for (const animation of animations) animation.cancel();
            if (nextRevealAt.current === end) nextRevealAt.current = previousRevealAt;
        };
    }, [characters, nextRevealAt]);

    return (
        <span ref={ref}>
            {text.slice(0, characters[0]?.index ?? text.length)}
            {characters.map(({ index, segment }) => (
                <span key={index}>{segment}</span>
            ))}
        </span>
    );
}

function StreamingText({ text, burst, fadeCharacters = true }: { text: string; burst?: number; fadeCharacters?: boolean }) {
    const [previous, setPrevious] = useState(() => ({ text, chunks: [{ start: 0, burst }] }));
    const nextRevealAt = useRef(0);
    let chunks = previous.chunks;

    if (text !== previous.text) {
        chunks = text.startsWith(previous.text)
            ? [...chunks, { start: previous.text.length, burst }].slice(-MAX_FADING_CHUNKS)
            : [];
        setPrevious({ text, chunks });
    }

    return (
        <>
            {text.slice(0, chunks[0]?.start ?? text.length)}
            {chunks.map(({ start, burst }, index) => {
                const chunk = text.slice(start, chunks[index + 1]?.start);
                if (burst !== undefined) return <BurstChunk key={start} text={chunk} burst={burst} />;
                if (fadeCharacters) return <FadingChunk key={start} text={chunk} nextRevealAt={nextRevealAt} />;
                return <Fragment key={start}>{chunk}</Fragment>;
            })}
        </>
    );
}

/** Only KaTeX-generated markup enters this boundary; raw Markdown HTML remains disabled. */
function MathFormula({ content, display }: { content: string; display: boolean }) {
    const html = useMemo(
        () =>
            katex.renderToString(content, {
                displayMode: display,
                output: 'htmlAndMathml',
                throwOnError: false,
                trust: false,
                strict: 'ignore',
                maxSize: 20,
                maxExpand: 1000,
            }),
        [content, display],
    );
    return createElement(display ? 'div' : 'span', {
        className: display ? 'my-3 max-w-full overflow-x-auto' : undefined,
        dangerouslySetInnerHTML: { __html: html },
    });
}
const tags = new Set([
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'blockquote',
    'ul',
    'ol',
    'li',
    'strong',
    'em',
    's',
    'a',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
]);

function isFenceClosed(token: MarkdownToken, lines: string[]): boolean {
    if (!token.map || token.map[1] <= token.map[0] + 1) return false;
    const last = (lines[token.map[1] - 1] ?? '').replace(/^(\s*> ?)+/, '').trim();
    return last.length >= token.markup.length && [...last].every((char) => char === token.markup[0]);
}

/** Parse Markdown tokens into React nodes; fences use the existing beUI code surface. */
export function ChatMarkdown({ text, streaming = false }: { text: string; streaming?: boolean }) {
    const tokens = useMemo(() => markdown.parse(text, {}), [text]);
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const container = useRef<HTMLDivElement>(null);
    const animatedBurst = useRef<number>(undefined);
    const [previous, setPrevious] = useState(() => ({ text, revision: 0, isBurst: text.length > MAX_FADING_CHARACTERS }));
    let burst = previous.isBurst ? previous.revision : undefined;

    if (text !== previous.text) {
        const revision = previous.revision + 1;
        const isBurst = text.length - previous.text.length > MAX_FADING_CHARACTERS && text.startsWith(previous.text);
        burst = isBurst ? revision : undefined;
        setPrevious({ text, revision, isBurst });
    }

    useLayoutEffect(() => {
        if (!streaming || burst === undefined || burst === animatedBurst.current || !canAnimateText()) return;
        animatedBurst.current = burst;
        const groups = container.current?.querySelectorAll(`[data-stream-burst="${burst}"] > span`);
        if (!groups?.length) return;
        const stagger = (BURST_REVEAL_MS - BURST_GROUP_FADE_MS) / Math.max(groups.length - 1, 1);
        groups.forEach((group, index) => {
            group.animate([{ opacity: 0 }, { opacity: 1 }], {
                delay: index * stagger,
                duration: BURST_GROUP_FADE_MS,
                easing: 'linear',
                fill: 'backwards',
            });
        });
    }, [burst, streaming]);

    function render(tokens: MarkdownToken[]): ReactNode[] {
        let cursor = 0;
        function children(): ReactNode[] {
            const nodes: ReactNode[] = [];
            while (cursor < tokens.length) {
                const key = cursor;
                const token = tokens[cursor++];
                if (token.nesting === -1) break;
                if (token.type === 'inline') {
                    nodes.push(<Fragment key={key}>{render(token.children ?? [])}</Fragment>);
                } else if (token.type === 'math_inline' || token.type === 'math_block') {
                    nodes.push(<MathFormula key={key} content={token.content} display={token.type === 'math_block'} />);
                } else if (token.type === 'fence' || token.type === 'code_block') {
                    const language = token.info.trim().split(/\s+/)[0] || 'text';
                    const code = token.content.replace(/\n$/, '');
                    const unfinished = streaming && token.type === 'fence' && !isFenceClosed(token, lines);
                    if (language.toLowerCase() === 'mermaid' && !unfinished) {
                        nodes.push(<ChatMermaid key={key} code={code} />);
                        continue;
                    }
                    nodes.push(
                        <CodeBlock
                            key={key}
                            code={code}
                            language={language}
                            status={unfinished ? 'streaming' : 'complete'}
                            className="my-3"
                        />,
                    );
                } else if (token.type === 'code_inline') {
                    nodes.push(
                        <code key={key}>
                            {streaming && typeof document !== 'undefined' && token.content ? (
                                <StreamingText text={token.content} burst={burst} fadeCharacters={false} />
                            ) : (
                                token.content
                            )}
                        </code>,
                    );
                } else if (token.type === 'text' && token.content && streaming && typeof document !== 'undefined') {
                    nodes.push(<StreamingText key={key} text={token.content} burst={burst} />);
                } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
                    nodes.push(<br key={key} />);
                } else if (token.type === 'hr') {
                    nodes.push(<hr key={key} className="my-4 border-border" />);
                } else if (token.type === 'image') {
                    const attrs = Object.fromEntries(token.attrs ?? []);
                    nodes.push(
                        <img
                            key={key}
                            src={attrs.src}
                            title={attrs.title}
                            alt={token.content}
                            loading="lazy"
                            className="my-3 max-w-full rounded-lg"
                        />,
                    );
                } else if (token.nesting === 1) {
                    const content = children();
                    if (token.hidden || !tags.has(token.tag)) {
                        nodes.push(<Fragment key={key}>{content}</Fragment>);
                        continue;
                    }
                    const attrs = Object.fromEntries(token.attrs ?? []);
                    const props: Record<string, unknown> = { key };
                    if (token.tag === 'a')
                        Object.assign(props, {
                            href: attrs.href,
                            title: attrs.title,
                            target: '_blank',
                            rel: 'noreferrer noopener',
                            className:
                                'rounded-sm text-blue-600 underline underline-offset-4 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        });
                    if (token.tag === 'ol' && attrs.start) props.start = Number(attrs.start);
                    if (token.tag === 'th' || token.tag === 'td') {
                        const alignment = attrs.style?.match(/text-align:(left|center|right)/)?.[1];
                        if (alignment) props.style = { textAlign: alignment };
                    }
                    nodes.push(createElement(token.tag, props, content));
                } else {
                    // HTML is disabled in the parser. React escapes text and code contents.
                    nodes.push(<Fragment key={key}>{token.content}</Fragment>);
                }
            }
            return nodes;
        }
        return children();
    }

    return (
        <div ref={container} className="min-w-0 break-words [&_h1]:my-4 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:my-3 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:my-3 [&_h3]:font-semibold [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-2">
            {render(tokens)}
        </div>
    );
}
