import { Outlet } from 'react-router-dom';
import { NavSlotProvider } from './slots.tsx';
import { Sidebar } from './sidebar';
import { FadingScrollArea } from './fading-scroll-area.tsx';

export function AppLayout() {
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
