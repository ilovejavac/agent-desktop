import { type ReactNode } from 'react';
import { PageHeaderSlot } from '../window-titlebar-slots.tsx';

/** 页面只提供标题与可选工具；桌面端放在窗口顶部，浏览器里显示为页内组件。 */
export function PageHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
    const isDesktop = window.waliIpc !== undefined;
    const content = (
        <div className="flex min-w-0 flex-1 items-center gap-4">
            <h1 className={`m-0 min-w-0 flex-1 truncate select-none text-[14px] leading-5 font-600 tracking-tight`}>{title}</h1>
            {children && (
                <div className="flex shrink-0 items-center gap-2 [app-region:no-drag] [-webkit-app-region:no-drag]">{children}</div>
            )}
        </div>
    );

    if (isDesktop) {
        return <PageHeaderSlot>{content}</PageHeaderSlot>;
    }

    return (
        <header className="sticky top-0 z-10 -mx-3 flex h-12 border-b border-gray-200 items-center gap-3 bg-[#fbfbfb]/85 px-3 backdrop-blur">
            {content}
        </header>
    );
}
