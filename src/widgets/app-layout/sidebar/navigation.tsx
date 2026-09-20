import type {NavItem} from "../types.ts";

export function NavigateBar({
                                to,
                                icon,
                                label,
                                variant = "primary",
                                end,
                            }: NavItem & {
    /** primary：左栏主导航；sub：分区二级导航（更紧凑、精确匹配） */
    variant?: "primary" | "sub";
    /** 不传时按 variant 推断，需要时可以显式覆盖 */
    end?: boolean;
}) {
    const isSub = variant === "sub";

    // 不传 end 时按 variant 推断：二级导航与首页都要精确匹配
    const isEnd = end ?? (isSub || to === "/");

    return (
        <NavLink
            to={to}
            className={({isActive}) =>
                [
                    "flex items-center gap-2 rounded-lg transition-colors",
                    isSub ? "px-3 py-1.5 text-sm" : "px-3 py-2",
                    isActive ? "bg-black/5 font-500" : "opacity-70 hover:bg-black/5",
                ].join(" ")
            }
            end={isEnd}
        >
            <span className={`${icon} text-lg shrink-0`}/>
            {label}
        </NavLink>
    );
}
