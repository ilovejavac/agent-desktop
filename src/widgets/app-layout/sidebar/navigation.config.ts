import type { TFunction } from 'i18next';
import type { NavItem } from '../types.ts';

/**
 * 应用侧栏的主导航。
 *
 * 导出的是**函数**而不是常量数组：label 要走 i18n，必须用「渲染当时的 t」求值 ——
 * 常量数组会在模块加载时就把文案定死，之后切换语言不会跟着更新。
 */
export function getNavItems(t: TFunction): NavItem[] {
    return [
        { to: '/', label: t('nav.chat'), icon: 'i-hugeicons-message-01' },
        { to: '/project', label: t('nav.project'), icon: 'i-hugeicons-folder-01' },
        // { to: '/automation', label: t('nav.automation'), icon: 'i-hugeicons-clock-01' },
        { to: '/extension', label: t('nav.extension'), icon: 'i-hugeicons-resources-add' },
        { to: '/usage', label: t('nav.usage'), icon: 'i-hugeicons-chart-03' },
        { to: '/setting', label: t('nav.settings'), icon: 'i-hugeicons-settings-02' },
    ];
}
