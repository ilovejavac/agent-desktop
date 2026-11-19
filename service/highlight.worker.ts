import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import { bundledLanguages, type BundledLanguage } from 'shiki/langs';
import githubLightHighContrast from '@shikijs/themes/github-light-high-contrast';
import githubDarkHighContrast from '@shikijs/themes/github-dark-high-contrast';

// Shiki includes its language grammars; load only the languages actually requested.
// All imports remain local to the Electron worker and work offline after packaging.
const ALIASES: Record<string, string> = {
    sh: 'bash',
    shell: 'bash',
    zsh: 'bash',
    js: 'javascript',
    jsx: 'tsx',
    ts: 'typescript',
    py: 'python',
    yml: 'yaml',
    golang: 'go',
    typescriptreact: 'tsx',
    javascriptreact: 'jsx',
};
const LIGHT_THEME = 'github-light-high-contrast';
const DARK_THEME = 'github-dark-high-contrast';
const MAX_HIGHLIGHT_CHARS = 40_000;

export interface HighlightedCode {
    palette: [light: string, dark: string][];
    lines: number[][];
}

const highlighterPromise = createHighlighterCore({
    engine: createJavaScriptRegexEngine({ forgiving: true }),
    themes: [githubLightHighContrast, githubDarkHighContrast],
    langs: [],
});
void highlighterPromise.catch(() => {});
const languageLoads = new Map<string, Promise<void>>();

export async function tokens(code: string, language: string): Promise<HighlightedCode | null> {
    language = language.trim().toLowerCase();
    language = ALIASES[language] ?? language;
    if (code.length > MAX_HIGHLIGHT_CHARS || !Object.hasOwn(bundledLanguages, language)) return null;
    try {
        const shiki = await highlighterPromise;
        const lang = language as BundledLanguage;
        let loading = languageLoads.get(lang);
        if (!loading) {
            loading = shiki.loadLanguage(bundledLanguages[lang]);
            languageLoads.set(lang, loading);
            void loading.catch(() => { languageLoads.delete(lang); });
        }
        await loading;
        const palette: [string, string][] = [];
        const colors = new Map<string, number>();
        const lines = shiki
            .codeToTokensWithThemes(code, {
                lang,
                themes: { light: LIGHT_THEME, dark: DARK_THEME },
            })
            .map((line) =>
                line.flatMap((token) => {
                    const light = token.variants.light?.color ?? 'currentColor';
                    const dark = token.variants.dark?.color ?? light;
                    const color = `${light}\u0000${dark}`;
                    let colorIndex = colors.get(color);
                    if (colorIndex === undefined) {
                        colorIndex = palette.length;
                        colors.set(color, colorIndex);
                        palette.push([light, dark]);
                    }
                    return [token.content.length, colorIndex];
                }),
            );
        return { palette, lines };
    } catch {
        return null;
    }
}

export default { tokens };
