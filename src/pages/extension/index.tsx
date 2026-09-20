import {PageHeader} from "@/widgets/app-layout";

export default function LibraryPage() {
    return (
        <>
            {/* 页面自己的 header：留在 <Outlet /> 里，跟着页面走 */}
            <PageHeader title="图书馆">
                <button type="button" className="rounded-md px-2 py-1 text-xs hover:bg-black/5">
                    新建
                </button>
            </PageHeader>

            <div className="py-3">
                library
            </div>
        </>
    );
}
