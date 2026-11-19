/**
 * i18n 初始化（i18next + react-i18next）。
 *
 * 语言是怎么定的（`detection.order`）：
 *   1. localStorage 里的 `wali.locale` —— 用户手动选过就以它为准，刷新/重开客户端都保持
 *   2. navigator.language(s) —— 没手动选过就跟随系统语言（Electron 里就是操作系统语言）
 *   3. 都不匹配 → fallbackLng（zh-CN）
 *
 * 文案在 messages.ts（单文件，key 在前、每个 key 自带全部语言），这里只负责初始化。
 *
 * 用法：
 *   - 组件里：`const { t } = useTranslation();` → `t("beui.toolResult.status.running")`
 *   - 语言开关：`const { locale, setLocale, followSystem } = useLocale();`
 *   - 非组件环境（工具函数/事件回调）：`import i18n from "@/shared/lib/i18n"` → `i18n.t(...)`
 *
 * 副作用式初始化：main.tsx 里 `import "@/shared/lib/i18n"`，必须在任何组件调用 t() 之前。
 * 语言包是同步打进 bundle 的，所以关掉 useSuspense（否则每个用 t 的组件都要有 Suspense 边界）。
 */
import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import { resources } from './messages.ts';
import { DEFAULT_LOCALE, LOCALES, normalizeLocale, STORAGE_KEY } from './types.ts';

export { LOCALE_LABELS, LOCALES, STORAGE_KEY, detectSystemLocale, normalizeLocale } from './types.ts';
export type { Locale } from './types.ts';
export { useLocale, type UseLocaleResult } from './use-locale.ts';

void i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
        resources,
        supportedLngs: [...LOCALES],
        fallbackLng: DEFAULT_LOCALE,
        /**
         * ⚠️ 不要开 `nonExplicitSupportedLngs`。它是为「supportedLngs 里放纯语言码（en / zh）」
         * 准备的，而这里放的是带 region 的完整码（zh-CN）。开了它 i18next 会把查找路径的 region
         * 剥成 "zh"，然后去 store 里找根本不存在的 "zh" —— store 里资源明明在、
         * `hasLoadedNamespace` 也是 true，但**每个 t() 都返回 key 原文**（实测踩到的坑）。
         * "en-US" → "en" 这类归一改在检测层做，见下面的 convertDetectedLanguage。
         *
         * 资源是 inline 打进 bundle 的，所以同步初始化（initAsync: false）：
         * 否则首帧渲染发生在 store 填充之前，页面上会短暂显示 key 原文。
         */
        initAsync: false,
        interpolation: {
            // React 自己会转义，i18next 再转一次会把 "&" 显示成 "&amp;"
            escapeValue: false,
        },
        detection: {
            order: ['localStorage', 'navigator'],
            lookupLocalStorage: STORAGE_KEY,
            caches: ['localStorage'],
            // 把检测到的任意语言标签归一到受支持的语言（"en-GB" → "en"，"zh-TW" / "ja" → fallback）
            convertDetectedLanguage: (lng: string) => normalizeLocale(lng) ?? DEFAULT_LOCALE,
        },
        react: {
            useSuspense: false,
        },
    });

export default i18n;
