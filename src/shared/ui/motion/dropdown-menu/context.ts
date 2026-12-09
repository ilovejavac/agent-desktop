// beUI registry · registry:components/motion/dropdown-menu/context.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { createContext, type MutableRefObject, useContext } from "react";
import type { Point } from "@/shared/ui/motion/dropdown-menu/placement.ts";

export type FocusTarget = "first" | "last" | "panel" | "none";

export interface RootContextValue {
  open: boolean;
  /**
   * `instant` skips the open or close animation: the keyboard asked for it,
   * and keyboard users open and close menus far too often to wait on motion.
   */
  setOpen: (open: boolean, focus?: FocusTarget, instant?: boolean) => void;
  focusTarget: FocusTarget;
  /** Whether the latest open or close skips its animation. */
  instant: boolean;
  menuId: string;
  triggerId: string;
  triggerRef: MutableRefObject<HTMLElement | null>;
  reduce: boolean;
  mounted: boolean;
  /** Plays the select sound when the menu's `sound` prop is on. */
  playSelect: () => void;
}

export const RootContext = createContext<RootContextValue | null>(null);

export function useRoot(component: string) {
  const context = useContext(RootContext);
  if (!context) throw new Error(`${component} must be used within <DropdownMenu>`);
  return context;
}

/** One open panel: the root menu or a submenu. */
export interface LevelContextValue {
  levelId: string;
  present: boolean;
  panelRef: MutableRefObject<HTMLDivElement | null>;
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  /** The highlight glides after the pointer, and jumps after a key. */
  glide: boolean;
  openSub: string | null;
  /** `instant` defaults to true when a focus target says the keyboard opened it. */
  setOpenSub: (id: string | null, focus?: FocusTarget, instant?: boolean) => void;
  subFocus: FocusTarget;
  /** Whether the submenu's latest open or close skips its animation. */
  subInstant: boolean;
  /** A pointer on its way from a submenu trigger to the submenu it opened. */
  grace: MutableRefObject<{ polygon: Point[]; until: number } | null>;
}

export const LevelContext = createContext<LevelContextValue | null>(null);

export function useLevel(component: string) {
  const context = useContext(LevelContext);
  if (!context) {
    throw new Error(`${component} must be used within <DropdownMenuContent>`);
  }
  return context;
}
