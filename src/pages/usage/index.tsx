
import { useTranslation } from "react-i18next";
import { PageHeader } from "@/widgets/app-layout";

export default function UsagePage() {
    const { t } = useTranslation();
    return (
        <>
            <PageHeader title={t("nav.usage")} />
            <div>
                usage page
            </div>
        </>
    )
}
