import { type ReactNode } from 'react';
import { createPortalSlots } from '@/shared/ui/portal-slots.tsx';

const navSlots = createPortalSlots<'nav'>();

export const NavSlotProvider = navSlots.Provider;

/** 侧边栏导航槽位的挂载点：没有内容时高度为 0，不占布局。 */
export function NavTarget({ className }: { className?: string }) {
    return <navSlots.Target name="nav" className={className} />;
}

/** 页面里的内容源：把 children 投递到 NavTarget 上。 */
export function NavSlot({ children }: { children: ReactNode }) {
    // 独立页面不在 AppLayout 里时，直接渲染内容。
    return (
        <navSlots.Slot name="nav" renderWithoutProvider>
            {children}
        </navSlots.Slot>
    );
}
