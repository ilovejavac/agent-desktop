import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/widgets/app-layout';

export default function LibraryPage() {
    const { t } = useTranslation();

    return (
        <>
            {/* 页面决定标题和右侧操作；桌面端投递到窗口顶部。 */}
            <PageHeader title={t('extension.library')}>
                <button
                    type="button"
                    className="rounded-lg bg-gray-900 px-3 py-1 text-xs font-600 text-white shadow-sm transition-colors hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900">
                    {t('extension.new')}
                </button>
            </PageHeader>

            <div className="py-3">library</div>
        </>
    );
}
