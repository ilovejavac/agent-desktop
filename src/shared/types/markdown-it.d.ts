/** The installed parser ships JavaScript; this is the token API used by our React renderer. */
declare module 'markdown-it' {
    export interface MarkdownToken {
        type: string;
        tag: string;
        nesting: number;
        content: string;
        info: string;
        markup: string;
        hidden: boolean;
        attrs: [string, string][] | null;
        map: [number, number] | null;
        children: MarkdownToken[] | null;
    }
    export default class MarkdownIt {
        constructor(options?: { html?: boolean; breaks?: boolean; linkify?: boolean });
        use<T>(plugin: (markdown: MarkdownIt, options: T) => void, options: T): this;
        parse(source: string, env: Record<string, unknown>): MarkdownToken[];
    }
}
