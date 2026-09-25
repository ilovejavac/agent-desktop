import {useTranslation} from "react-i18next";
import {PageHeader} from "@/widgets/app-layout";

export default function LibraryPage() {
    const {t} = useTranslation();

    return (
        <>
            {/* 页面自己的 header：留在 <Outlet /> 里，跟着页面走 */}
            <PageHeader title={t("extension.library")}>
                <button type="button" className="rounded-md px-2 py-1 text-xs hover:bg-black/5">
                    {t("extension.new")}
                </button>
            </PageHeader>

            <div className="py-3">
                library
            </div>
        </>
    );
}
