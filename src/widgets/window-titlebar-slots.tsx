import { type ReactNode } from 'react';
import { createPortalSlots } from '@/shared/ui/portal-slots.tsx';

type TitlebarArea = 'sidebar-tools' | 'page-header';
const titlebarSlots = createPortalSlots<TitlebarArea>();

export const WindowTitlebarSlotsProvider = titlebarSlots.Provider;

export function WindowTitlebarTarget({ area, className }: { area: TitlebarArea; className?: string }) {
    return <titlebarSlots.Target name={area} className={className} />;
}

export function SidebarToolsSlot({ children }: { children: ReactNode }) {
    return <titlebarSlots.Slot name="sidebar-tools">{children}</titlebarSlots.Slot>;
}

export function PageHeaderSlot({ children }: { children: ReactNode }) {
    return <titlebarSlots.Slot name="page-header">{children}</titlebarSlots.Slot>;
}
