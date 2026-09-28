// app/router 用的是默认导入（import AppLayout from "@/widgets/app-layout"）
export { AppLayout } from "./app-layout.tsx";
// 外壳内部自己用相对路径引 NavSlotProvider / NavTarget，不对外暴露。
export { NavSlot } from "./slots.tsx";
export { NavList, NavigateBar } from "./sidebar";
export { PageHeader } from "./page-header.tsx";
export { SidebarToolsSlot } from "../window-titlebar-slots.tsx";
export type { NavItem } from "./types.ts";
