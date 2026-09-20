import {navItems} from "./navigation.config.ts";
import {NavigateBar} from "./navigation.tsx";
import {SlotTarget} from "../slots.tsx";
import {Divider} from "@/shared/ui/divider";

export function Sidebar() {
    return (
        <aside className="flex w-56 shrink-0 flex-col gap-1 overflow-y-auto border-black/10 p-3">
            <div className="p-3 h-12 text-sm font-600 opacity-60 bg-red-100"/>

            <nav className="flex flex-col gap-1">
                {navItems.map((item) => <NavigateBar key={item.to} {...item} />)}
            </nav>

            <Divider/>

            <SlotTarget name="subNav"/>
        </aside>
    );
}
