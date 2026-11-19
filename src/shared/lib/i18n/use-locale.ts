/**
 * 语言设置 hook：给「手动配置语言」的 UI 用。
 *
 * 三件事：
 *   - 读当前语言（归一过的 Locale，不是 i18next 内部的 "zh-Hans" 这类中间值）
 *   - 切换语言（写 localStorage，下次启动仍然生效）
 *   - 回到「跟随系统」（清掉 localStorage，重新读 navigator）
 */
import { useTranslation } from 'react-i18next';
import { DEFAULT_LOCALE, detectSystemLocale, type Locale, LOCALE_LABELS, LOCALES, normalizeLocale, STORAGE_KEY } from './types.ts';

export interface UseLocaleResult {
    /** 当前生效的语言。 */
    locale: Locale;
    /** 可选语言（顺序即展示顺序）。 */
    locales: typeof LOCALES;
    /** 语言自身的写法，用于选择器选项文案。 */
    labels: Record<Locale, string>;
    /** true = 用户手动选过；false = 正在跟随系统语言。 */
    isManual: boolean;
    setLocale: (locale: Locale) => void;
    /** 清掉手动选择，回到跟随系统语言。 */
    followSystem: () => void;
}

export function useLocale(): UseLocaleResult {
    const { i18n } = useTranslation();

    const locale = normalizeLocale(i18n.resolvedLanguage) ?? normalizeLocale(i18n.language) ?? DEFAULT_LOCALE;

    const isManual = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) !== null;

    return {
        locale,
        locales: LOCALES,
        labels: LOCALE_LABELS,
        isManual,
        setLocale: (next) => {
            void i18n.changeLanguage(next);
        },
        followSystem: () => {
            if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
            // 显式算一次系统语言：不依赖 detector 的内部行为，也让「跟随系统」这一步可测
            void i18n.changeLanguage(detectSystemLocale());
        },
    };
}
