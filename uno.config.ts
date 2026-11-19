import { presetWind4 } from '@unocss/preset-wind4';
import { defineConfig, presetIcons, transformerDirectives, transformerVariantGroup } from 'unocss';
import { theme, variants } from './uno.theme';

export default defineConfig({
    // 语义 token（背景/文字/边框/ring…）与 presetWind4 缺失的 pointer-* 变体，
    // 都定义在 src/app/theme.ts；变量的值在 src/app/global.css。两处必须同时改。
    theme,
    variants,
    presets: [
        // Tailwind v4 compatible preset
        presetWind4(),
        // 图标：构建期把**用到的**图标编译成 CSS —— 纯 CSS、零运行时 JS、不打包整个图标集
        // 用法：<span className="i-hugeicons-clock-01" />（尺寸用 text-* 控制，颜色跟随文字）
        // 加新集合：bun add -d @iconify-json/<集合名>，然后用 i-<集合名>-<图标名>；
        //           装完要重启 dev server 才会生效。集合去 icones.js.org 搜。
        presetIcons({
            // 默认 mode: "auto" —— SVG 含 currentColor 时自动走 mask，因此颜色跟随文字，
            // 深色模式无需额外处理；也可用 i-hugeicons-clock-01?bg 强制背景模式
            // 图标名写错时给出警告，而不是静默渲染成空白
            warn: true,
            // span 默认是 inline，不设 display 的话 width/height 不生效，图标会塌成 0 尺寸
            extraProperties: {
                display: 'inline-block',
                'vertical-align': 'middle',
            },
        }),
    ],
    content: {
        pipeline: {
            // UnoCSS 默认扫描范围不含纯 .ts / .js
            // （默认值：vue|svelte|[jt]sx|mdx?|astro|elm|php|phtml|marko|html），
            // 于是写在 .ts 配置文件里的类名/图标名不会被抽取、会静默失效（已实测）。
            // 这里把 ts 补进默认列表。
            // 注意：仍必须是**完整字面量**——`i-hugeicons-${name}` 这类拼接不会被抽取，
            // 动态图标名请用 safelist；另外集合名未装在 node_modules 也会直接失效。
            include: [/\.(vue|svelte|[jt]sx|ts|mdx?|astro|elm|php|phtml|marko|html)($|\?)/],
        },
    },
    transformers: [
        // `@apply` / `@screen` support inside css
        transformerDirectives(),
        // `hover:(bg-red text-white)` -> `hover:bg-red hover:text-white`
        transformerVariantGroup(),
    ],
});
