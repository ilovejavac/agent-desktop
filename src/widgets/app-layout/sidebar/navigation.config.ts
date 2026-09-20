import type { NavItem } from "../types.ts";

/** The primary navigation shown in the application sidebar. */
export const navItems: NavItem[] = [
  { to: "/", label: "对话", icon: "i-hugeicons-message-01" },
  { to: "/project", label: "项目", icon: "i-hugeicons-folder-01" },
  { to: "/automation", label: "自动化", icon: "i-hugeicons-time-schedule" },
  { to: "/extension", label: "扩展", icon: "i-hugeicons-resources-add" },
  { to: "/usage", label: "统计", icon: "i-hugeicons-chart-03" },
];
