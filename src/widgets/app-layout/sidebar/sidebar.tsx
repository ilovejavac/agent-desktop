import { useTranslation } from 'react-i18next';
import { getNavItems } from './navigation.config.ts';
import { NavList } from './navigation.tsx';
import { NavTarget } from '../slots.tsx';
import { Divider } from '@/shared/ui/divider';

export function Sidebar() {
    const { t } = useTranslation();

    return (
        <aside className="flex w-60 shrink-0 flex-col gap-1 overflow-y-auto border-black/10 p-3">
            {/*<div className="p-3 h-12 text-sm font-600 opacity-60 bg-red-100" />*/}

            {/* 主导航：整组共享一块跟着鼠标移动的高亮（行自己不画 hover 背景） */}
            <nav>
                <NavList items={getNavItems(t)} className="gap-1" />
            </nav>

            <Divider />

            <NavTarget />
        </aside>
    );
}
