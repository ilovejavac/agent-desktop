import {NavigateBar, type NavItem, NavSlot} from "@/widgets/app-layout";


const sectionNavItems: NavItem[] = [
    {to: "/1", label: "session-1", icon: ""},
    {to: "/2", label: "session-2", icon: ""},
    {to: "/3", label: "session-3", icon: ""},
    {to: "/4", label: "session-4", icon: ""},
];

export function ChatSidebar() {

    return (
        <>
            <NavSlot>
                <nav className="flex flex-col gap-2">
                    {sectionNavItems.map((item) => <NavigateBar key={item.to} {...item} variant="sub"/>)}
                </nav>
            </NavSlot>
        </>
    )
}