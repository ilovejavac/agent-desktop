
import { useTranslation } from "react-i18next";
import { PageHeader } from "@/widgets/app-layout";

export default function ProjectPage() {
    const { t } = useTranslation();
    return (
        <>
            <PageHeader title={t("nav.project")} />
            <div>
                project page
            </div>
        </>
    )
}
