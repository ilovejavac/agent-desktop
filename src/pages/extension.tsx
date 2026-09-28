import {useTranslation} from "react-i18next";
import {NavList, NavSlot} from "@/widgets/app-layout";
import type {NavItem} from "@/widgets/app-layout";

/**
 * 图书馆分区的布局（src/pages/extension.tsx）。
 *
 * 文件树：src/pages/extension.tsx + src/pages/extension/** → 嵌套路由，
 * 父路由 component 就是本文件，子页面渲染在下面的 <Outlet /> 里。
 *
 * 这里只做「外壳管不到、但整个分区共享」的事：
 * 把二级导航投递到 AppLayout 左栏（<Outlet /> 之外的位置，页面内容改不到）。
 * 侧栏导航只有这一个槽位，所以 <NavSlot> 不带 name。
 * header 不在这里 —— 每个页面自己的 header 由页面自己在 <Outlet /> 里渲染。
 */
export default function LibraryView() {
    const {t} = useTranslation();
    const sectionNavItems: NavItem[] = [
        {to: "/extension", label: t("extension.library"), icon: "i-hugeicons-archive-01"},
        {to: "/extension/plugins", label: t("extension.plugins"), icon: "i-hugeicons-plug-socket"},
        {to: "/extension/skills", label: t("extension.skills"), icon: "i-hugeicons-wrench-01"},
        {to: "/extension/connects", label: t("extension.connects"), icon: "i-hugeicons-flow-connection"},
    ];

    return (
        <>
            <NavSlot>
                {/* 放什么完全由这个文件决定：链接、搜索框、分组、折叠都可以。
                    用 <NavList /> 的话，整组共享一块跟着鼠标走的高亮底色 */}
                <nav>
                    <NavList items={sectionNavItems} variant="sub" className="gap-2"/>
                </nav>
            </NavSlot>

            <Outlet/>
        </>
    );
}
