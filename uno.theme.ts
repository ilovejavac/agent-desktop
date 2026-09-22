/**
 * UnoCSS 的主题补充：只做一件事 —— 把 `src/app/global.css` 里定义的语义 token
 * 接到 UnoCSS 的 utility 名上，好让 registry 组件里的 `bg-background` /
 * `text-muted-foreground` / `border-border` / `ring-ring` 这些类真的能生成 CSS。
 *
 * 为什么必须两处一起改：
 *   - UnoCSS 认的是 theme 里的 key（theme.colors.primary → 才能解析 bg-primary）；
 *   - 变量的值住在 global.css 的 :root / .dark 里（这样 `var(--foreground)`、
 *     dark: 变体、内联 style 覆盖才能同时成立）。
 *   只改一处的结果是「类名在，CSS 是空的」，不会报错。
 *
 * 颜色值刻意写成 `var(--x)` 而不是直接写色值：registry 组件在任意值里会直接写
 * `bg-[linear-gradient(...var(--muted-foreground)...)]`，那部分绕过 UnoCSS，
 * 只有 CSS 变量本体能让它变色。
 */
import type { Variant } from "unocss";

/** beUI registry 组件用到的语义色（shadcn 命名）。变量本体见 src/app/global.css。 */
const semanticColors = {
    background: "var(--background)",
    foreground: "var(--foreground)",
    card: { DEFAULT: "var(--card)", foreground: "var(--card-foreground)" },
    popover: { DEFAULT: "var(--popover)", foreground: "var(--popover-foreground)" },
    primary: { DEFAULT: "var(--primary)", foreground: "var(--primary-foreground)" },
    secondary: { DEFAULT: "var(--secondary)", foreground: "var(--secondary-foreground)" },
    muted: { DEFAULT: "var(--muted)", foreground: "var(--muted-foreground)" },
    accent: { DEFAULT: "var(--accent)", foreground: "var(--accent-foreground)" },
    destructive: { DEFAULT: "var(--destructive)", foreground: "var(--destructive-foreground)" },
    success: "var(--success)",
    warning: "var(--warning)",
    /** `border-border` / `divide-border` / `bg-border` 都靠这个 key。 */
    border: "var(--border)",
    "border-strong": "var(--border-strong)",
    input: "var(--input)",
    ring: "var(--ring)",
} as const;

export const theme = {
    colors: semanticColors,

    /**
     * presetWind4 的 `animate-<name>` 从 theme.animation.keyframes 取 @keyframes 本体，
     * 并自己把 `duration timingFn count` 拼成 animation（count 默认是 1，所以要显式 infinite）。
     * 时长与方向由 marquee 组件写在内联 style 里覆盖。
     */
    animation: {
        keyframes: {
            marquee: "{from{transform:translateX(0)}to{transform:translateX(calc(-100% - var(--gap)))}}",
            "marquee-vertical":
                "{from{transform:translateY(0)}to{transform:translateY(calc(-100% - var(--gap)))}}",
        },
        counts: { marquee: "infinite", "marquee-vertical": "infinite" },
    },

    /**
     * `transition-[mask-image]` 这类写法要走 theme.property 才能解析：
     * presetWind4 的 transition 规则先查 theme.property，查不到再问 UnoCSS 的已知属性表，
     * 而 `mask-image` 不在那张表里（`border-color` / `font-size` 在，所以只有它失效）。
     */
    property: {
        "mask-image": "mask-image",
    },

    /** registry 的 prediction-market-card 用 `font-display` 做标题；本项目只有一套字体。 */
    font: {
        display: ["inherit"],
    },
} as const;

/**
 * Tailwind v4 的 `pointer-*` / `any-pointer-*` 变体，presetWind4 66 里没有。
 * registry 用 `pointer-coarse:` 表达「触屏上别做强 hover 效果」，共 37 处，所以要补。
 */
const pointerMedia: Array<[string, string]> = [
    ["pointer-coarse", "(pointer: coarse)"],
    ["pointer-fine", "(pointer: fine)"],
    ["pointer-none", "(pointer: none)"],
    ["any-pointer-coarse", "(any-pointer: coarse)"],
    ["any-pointer-fine", "(any-pointer: fine)"],
    ["any-pointer-none", "(any-pointer: none)"],
];

export const variants: Variant[] = [
    (matcher: string) => {
        const hit = pointerMedia.find(([prefix]) => matcher.startsWith(`${prefix}:`));
        if (!hit) return undefined;
        const [prefix, media] = hit;
        return { matcher: matcher.slice(prefix.length + 1), parent: `@media ${media}` };
    },
];
