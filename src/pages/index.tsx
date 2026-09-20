import type {NavItem} from "@/widgets/app-layout";
import {LayoutSlot, NavigateBar} from "@/widgets/app-layout";

const subNavItems: NavItem[] = [
    {to: "/1", label: "全部", icon: ""},
    {to: "/2", label: "设置", icon: ""},
];

export default function ChatPage() {
    return (
        <>
            <LayoutSlot name="subNav">
                {/* 放什么完全由这个文件决定：链接、搜索框、分组、折叠都可以 */}
                <nav className="flex flex-col gap-1">
                    {subNavItems.map((item) => <NavigateBar key={item.to} {...item} variant="sub"/>)}
                </nav>
            </LayoutSlot>

            <Outlet/>
        </>
    );
}
