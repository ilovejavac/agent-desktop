import { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { NavSlotProvider } from './slots.tsx';
import { Sidebar } from './sidebar';
import { FadingScrollArea } from './fading-scroll-area.tsx';

export function AppLayout() {
    const { pathname } = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        const handleNewChat = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return;
            if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'n') return;

            event.preventDefault();
            if (!event.repeat) void navigate('/', { replace: pathname === '/', state: { focusComposer: true } });
        };

        window.addEventListener('keydown', handleNewChat);
        return () => window.removeEventListener('keydown', handleNewChat);
    }, [navigate, pathname]);

    return (
        <NavSlotProvider>
            <div className={`flex bg-gray-100/40 ${window.waliIpc ? 'min-h-0 flex-1' : 'h-screen'}`}>
                <Sidebar />

                {/* 内容区是唯一的滚动容器。 */}
                <FadingScrollArea>
                    <Outlet />
                </FadingScrollArea>
            </div>
        </NavSlotProvider>
    );
}
