/**
 * i18n 的静态元数据（语言枚举、显示名、持久化 key）。
 *
 * 为什么单独一个文件：语言包（locales/*.ts）与初始化（index.ts）都要用这些常量，
 * 而且 useLocale() 要在不 import i18next 实例的前提下拿到它们，避免循环依赖。
 */

/** 支持的语言。数组顺序就是语言选择器里的展示顺序。 */
export const LOCALES = ['zh-CN', 'en'] as const;

export type Locale = (typeof LOCALES)[number];

/**
 * 语言自身的写法（中文显示「简体中文」、英文显示「English」），不放进语言包：
 * 它是「语言的名字」，不是「被翻译的文案」—— 中文界面下英文选项也该写 English。
 */
export const LOCALE_LABELS: Record<Locale, string> = {
    'zh-CN': '简体中文',
    en: 'English',
};

/**
 * 系统语言不在支持列表里时的兜底。
 * 选 zh-CN 而不是 en：产品默认面向中文用户，vendored 组件的英文只是「原文」而非「默认」。
 */
export const DEFAULT_LOCALE: Locale = 'zh-CN';

/** localStorage key。语言检测器（i18next-browser-languagedetector）也读这一个。 */
export const STORAGE_KEY = 'wali.locale';

/** 把任意语言标签（"zh" / "zh-Hans-CN" / "en-US" …）归一到支持的语言。 */
export function normalizeLocale(language: string | undefined): Locale | undefined {
    if (!language) return undefined;
    const lower = language.toLowerCase();
    if (lower.startsWith('zh')) return 'zh-CN';
    if (lower.startsWith('en')) return 'en';
    return undefined;
}

/**
 * 读系统/浏览器语言（Electron 里就是操作系统语言）。
 * navigator.languages 是按偏好排序的列表，逐个试第一个能归一的。
 */
export function detectSystemLocale(): Locale {
    if (typeof navigator === 'undefined') return DEFAULT_LOCALE;
    const candidates = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const candidate of candidates) {
        const normalized = normalizeLocale(candidate);
        if (normalized) return normalized;
    }
    return DEFAULT_LOCALE;
}
