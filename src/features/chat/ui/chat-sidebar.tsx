import { type NavItem, NavList, NavSlot } from '@/widgets/app-layout';

const sectionNavItems: NavItem[] = [
    { to: '/1', label: 'session-1', icon: '' },
    { to: '/2', label: 'session-2', icon: '' },
    { to: '/3', label: 'session-3', icon: '' },
    { to: '/4', label: 'session-4', icon: '' },
];

export function ChatSidebar() {
    return (
        <>
            <NavSlot>
                {/* 二级导航和主导航一样整组共享一块移动高亮 */}
                <nav>
                    <NavList items={sectionNavItems} variant="sub" className="gap-2" />
                </nav>
            </NavSlot>
        </>
    );
}
