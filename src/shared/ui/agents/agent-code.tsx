// beUI registry · registry:components/agents/agent-code.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 移除 shiki 直连，改走桌面端 highlight worker；着色缓存改为有界 LRU
import { type CSSProperties, Fragment, useEffect, useState, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils.ts';
import { desktop, isThreadConnected, observeThreadConnection } from '@/shared/lib/ipc.ts';

export type AgentCodeLanguage = 'bash' | 'diff' | 'json' | 'text' | 'tsx' | 'typescript' | (string & {});

export interface AgentCodeToken {
    content: string;
    offset: number;
    light?: string;
    dark?: string;
}

export type AgentCodeTokenLines = AgentCodeToken[][];

export interface AgentCodeProps {
    code: string;
    language?: AgentCodeLanguage;
    className?: string;
}

export interface AgentCodeLineProps {
    code: string;
    tokens?: AgentCodeToken[];
    className?: string;
}

const MAX_ENTRIES = 200;
const MAX_TOTAL_CHARS = 256 * 1024;
const HIGHLIGHT_TIMEOUT_MS = 10_000;

interface CachedTokenLines {
    lines: AgentCodeTokenLines | null;
    chars: number;
}

const tokenCache = new Map<string, CachedTokenLines>();
let cachedChars = 0;
let connectionEpoch = 0;
const connectionEpochListeners = new Set<() => void>();
let stopObservingConnection: (() => void) | undefined;

function tokenCacheKey(code: string, language: AgentCodeLanguage, epoch: number) {
    return `${epoch}\u0000${language}\u0000${code}`;
}

function notifyConnectionEpoch() {
    for (const listener of [...connectionEpochListeners]) listener();
}

function subscribeConnectionEpoch(listener: () => void) {
    connectionEpochListeners.add(listener);
    stopObservingConnection ??= observeThreadConnection('highlight', (connected) => {
        if (!connected) {
            tokenCache.clear();
            cachedChars = 0;
        }
        connectionEpoch++;
        notifyConnectionEpoch();
    });
    return () => {
        connectionEpochListeners.delete(listener);
        if (connectionEpochListeners.size) return;
        stopObservingConnection?.();
        stopObservingConnection = undefined;
    };
}

function getConnectionEpoch() {
    return connectionEpoch;
}

function readTokenCache(key: string) {
    const entry = tokenCache.get(key);
    if (!entry) return undefined;
    tokenCache.delete(key);
    tokenCache.set(key, entry);
    return entry;
}

function writeTokenCache(key: string, entry: CachedTokenLines) {
    const previous = tokenCache.get(key);
    if (previous) {
        cachedChars -= previous.chars;
        tokenCache.delete(key);
    }
    tokenCache.set(key, entry);
    cachedChars += entry.chars;
    while (tokenCache.size > MAX_ENTRIES || cachedChars > MAX_TOTAL_CHARS) {
        const oldest = tokenCache.keys().next().value;
        if (oldest === undefined) break;
        const evicted = tokenCache.get(oldest);
        tokenCache.delete(oldest);
        cachedChars -= evicted?.chars ?? 0;
    }
}

function decodeTokenLines(
    code: string,
    payload: {
        palette: [string, string][];
        lines: number[][];
    },
): AgentCodeTokenLines | null {
    const sourceLines = code.split('\n');
    if (payload.lines.length !== sourceLines.length) return null;

    const result: AgentCodeTokenLines = [];
    let offset = 0;
    for (const runs of payload.lines) {
        const newline = code.indexOf('\n', offset);
        const end = newline === -1 ? code.length : newline;
        // shiki 会把 CRLF 的 \r 丢掉，token 长度只覆盖到 \r 之前，这里跟着它的口径算行尾。
        const contentEnd = end > offset && code[end - 1] === '\r' ? end - 1 : end;
        const tokens: AgentCodeToken[] = [];
        if (runs.length % 2 !== 0) return null;
        for (let index = 0; index < runs.length; index += 2) {
            const length = runs[index];
            const paletteIndex = runs[index + 1];
            const colors = payload.palette[paletteIndex];
            if (!Number.isInteger(length) || length < 0 || !Number.isInteger(paletteIndex) || !colors || offset + length > contentEnd) {
                return null;
            }
            const content = code.slice(offset, offset + length);
            tokens.push({
                content,
                offset,
                light: colors[0],
                dark: colors[1],
            });
            offset += length;
        }
        if (offset !== contentEnd) return null;
        result.push(tokens);
        if (newline !== -1) offset = newline + 1;
    }
    return result;
}

export function useAgentCodeTokens(code: string, language: AgentCodeLanguage, enabled = true) {
    const epoch = useSyncExternalStore(subscribeConnectionEpoch, getConnectionEpoch, getConnectionEpoch);
    const key = tokenCacheKey(code, language, epoch);
    const cached = enabled ? readTokenCache(key) : undefined;
    const [result, setResult] = useState<{
        key: string;
        epoch: number;
        code: string;
        language: AgentCodeLanguage;
        lines: AgentCodeTokenLines | null;
    } | null>(cached ? { key, epoch, code, language, lines: cached.lines } : null);

    useEffect(() => {
        if (!enabled) return;
        if (!isThreadConnected('highlight')) {
            setResult(null);
            return;
        }
        const current = readTokenCache(key);
        if (current) {
            setResult({ key, epoch, code, language, lines: current.lines });
            return;
        }

        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        // cache=false 只用于超时/异常：这类失败是瞬时的，不能写进缓存，否则同一段代码再也不会重试。
        const apply = (lines: AgentCodeTokenLines | null, cache = true) => {
            if (cancelled || epoch !== getConnectionEpoch()) return;
            if (cache) writeTokenCache(key, { lines, chars: code.length });
            setResult({ key, epoch, code, language, lines });
        };
        timer = setTimeout(() => apply(null, false), HIGHLIGHT_TIMEOUT_MS);
        void Promise.resolve()
            .then(() => desktop.highlight.tokens(code, language))
            .then((payload) => {
                apply(payload ? decodeTokenLines(code, payload) : null);
            })
            .catch(() => {
                apply(null, false);
            })
            .finally(() => clearTimeout(timer));
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [code, enabled, epoch, key, language]);

    if (!enabled) return null;
    if (result?.epoch !== epoch) return null;
    if (result.key === key) return result.lines;
    if (result.language === language && code.startsWith(result.code)) {
        return result.lines;
    }
    return null;
}

export function AgentCodeLine({ code, tokens, className }: AgentCodeLineProps) {
    return (
        <span className={className}>
            {tokens
                ? tokens.map((token) => (
                      <span
                          key={`${token.offset}-${token.content}`}
                          style={
                              {
                                  '--agent-code-light': token.light ?? 'currentColor',
                                  '--agent-code-dark': token.dark ?? token.light ?? 'currentColor',
                              } as CSSProperties
                          }
                          className="text-[var(--agent-code-light)] dark:text-[var(--agent-code-dark)]">
                          {token.content}
                      </span>
                  ))
                : code}
        </span>
    );
}

export function AgentCode({ code, language = 'bash', className }: AgentCodeProps) {
    const tokens = useAgentCodeTokens(code, language);
    let offset = 0;
    const lines = code.split('\n').map((content) => {
        const line = { content, offset };
        offset += content.length + 1;
        return line;
    });

    return (
        <pre className={cn('m-0 overflow-x-auto whitespace-pre font-mono text-xs leading-5 text-foreground/85', className)}>
            <code>
                {lines.map((line, index) => (
                    <Fragment key={line.offset}>
                        <AgentCodeLine code={line.content} tokens={tokens?.[index]} />
                        {index < lines.length - 1 ? '\n' : null}
                    </Fragment>
                ))}
            </code>
        </pre>
    );
}
