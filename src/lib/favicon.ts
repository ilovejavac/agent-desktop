// beUI registry · registry:lib/favicon.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
/** Resolve a website URL to its conventional root favicon location. */
export function getFaviconUrl(value: string) {
    try {
        return new URL('/favicon.ico', value).toString();
    } catch {
        return null;
    }
}
