/**
 * 设置页（/setting）。
 *
 * 目前只有一项应用级配置：界面语言。语言默认跟随系统，可手动指定（见 LocaleSwitcher）。
 * 后续加设置项时，继续在这个文件里按 <section> 往下排。
 */
import { useTranslation } from 'react-i18next';
import { detectSystemLocale, LOCALE_LABELS } from '@/shared/lib/i18n/index.ts';
import { LocaleSwitcher } from '@/shared/ui/locale-switcher.tsx';
import { PageHeader } from '@/widgets/app-layout';

export default function SettingPage() {
    const { t } = useTranslation();

    return (
        <>
            <PageHeader title={t('common.settings')} />

            <section className="mx-1 mt-4 rounded-2xl border border-border bg-card p-4">
                <header className="mb-3">
                    <h2 className="text-sm font-600 text-foreground">{t('common.language')}</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {t('common.followSystemDetail', {
                            locale: LOCALE_LABELS[detectSystemLocale()],
                        })}
                    </p>
                </header>
                <LocaleSwitcher />
            </section>
        </>
    );
}
