/**
 * 设置页（/setting）。
 *
 * 目前只有一项应用级配置：界面语言。语言默认跟随系统，可手动指定（见 LocaleSwitcher）。
 * 后续加设置项时，继续在这个文件里按 <section> 往下排。
 */
import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { detectSystemLocale, LOCALE_LABELS } from '@/shared/lib/i18n/index.ts';
import { LocaleSwitcher } from '@/shared/ui/locale-switcher.tsx';
import { PageHeader } from '@/widgets/app-layout';
import { ModelSettings } from './model-settings.tsx';

export default function SettingPage() {
    const { t } = useTranslation();

    return (
        <main className="mx-auto w-full max-w-6xl pb-8">
            <PageHeader title={t('common.settings')} />

            <section className="mx-1 mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-b border-border pb-6">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl border border-[#e3e5e7] bg-[#f8f9fa] text-[#5f6368]">
                        <Languages aria-hidden="true" className="size-5" />
                    </span>
                    <div className="min-w-0">
                        <h2 className="text-base font-600 text-foreground">{t('common.language')}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {t('common.followSystemDetail', {
                                locale: LOCALE_LABELS[detectSystemLocale()],
                            })}
                        </p>
                    </div>
                </div>
                <LocaleSwitcher className="flex-row flex-wrap items-center gap-x-2 gap-y-1" />
            </section>
            <ModelSettings />
        </main>
    );
}
