import { useReducedMotion } from 'motion/react';
import { NavLink } from 'react-router-dom';
import { EASE_OUT } from '@/lib/ease.ts';
import { cn } from '@/shared/lib/cn';
import { AnimatedSidebarMenuItem } from '@/shared/ui/motion/animated-sidebar.tsx';
import type { NavItem } from '../types.ts';
import { SharedLayoutBg } from '@/shared/ui/motion/shared-layout-bg.tsx';

const ROW_COLLAPSE = { type: 'spring', bounce: 0, duration: 0.24 } as const;

/** 这一行「划过去高亮」画在哪一层。 */
export type NavHoverSurface = 'self' | 'list';

export function NavigateBar({
    to,
    icon,
    label,
    labelContent,
    trailing,
    action,
    variant = 'primary',
    end,
    hoverSurface = 'self',
}: NavItem & {
    /** primary：左栏主导航；sub：分区二级导航（更紧凑、精确匹配） */
    variant?: 'primary' | 'sub';
    /** 不传时按 variant 推断，需要时可以显式覆盖 */
    end?: boolean;
    /**
     * self：这一行自己画 hover 背景（单独用 NavigateBar 时的默认行为）。
     * list：这一行在 <NavList /> 里，hover 背景由列表那块「跟着鼠标走」的高亮负责，
     *       行自己不再画，否则两层叠起来会变深。
     */
    hoverSurface?: NavHoverSurface;
}) {
    const isSub = variant === 'sub';

    // 不传 end 时按 variant 推断：二级导航与首页都要精确匹配
    const isEnd = end ?? (isSub || to === '/');

    return (
        <NavLink
            to={to}
            className={({ isActive }) =>
                cn(
                    'flex items-center gap-2 rounded-lg transition-colors',
                    isSub ? 'px-3 py-1.5 text-sm' : 'px-3 py-2',
                    action && 'pr-9',
                    isActive
                        ? 'bg-[var(--nav-highlight)] font-500'
                        : ['opacity-70', hoverSurface === 'self' && 'hover:bg-[var(--nav-highlight)]'],
                )
            }
            end={isEnd}>
            <span className={`${icon} text-lg shrink-0`} />
            {isSub ? (
                <span className="min-w-0 flex-1 truncate" title={label}>
                    {labelContent ?? label}
                </span>
            ) : (labelContent ?? label)}
            {trailing}
        </NavLink>
    );
}

/**
 * 一组导航项，整组共享一块「背景跟着鼠标走」的高亮：鼠标离开列表才淡出，
 * 行与行之间只是滑过去（实现见 @/shared/ui/motion/shared-layout-bg）。
 *
 * 高亮用的是实色 `--nav-highlight`（见 src/app/global.css），和选中行底色是同一个值。
 * 这一点是整个交互能成立的关键，三条路都试过、也都量过：
 *   - 两边都用 5% 半透明黑：滑到选中行上会叠成 ~10%，即「划过选中项变暗」；
 *   - 选中行 hover 时把底色让出去：底色是一瞬间交出去的，高亮却要滑 ~370ms 才到，
 *     中间整段选中项是空的，即「鼠标移过去高亮突然消失」；
 *   - 把落在选中行上的高亮藏掉（visibility:hidden）：滑过去时高亮确实不叠了，
 *     但它自己也看不见了，看起来还是「高亮又突然消失」（实测 40ms 时就已经 hidden）。
 * 实色 + 共用 token 之后：滑过去看得见，落地时与选中底色像素完全一致，不叠深也不用隐藏。
 *
 * 结构约束：SharedLayoutBg 会把**直接子元素**当作行容器（给它加 relative、挂
 * onMouseEnter、把内容包进 relative z-10），所以这里渲染的是 <li>，链接在它里面 ——
 * 不能直接把 <NavigateBar /> 当子元素，那样注入的 props 没人接。
 *
 * 行距（gap-*）由调用方通过 className 传，别在这里设默认值：cn() 不去重冲突类，
 * 默认 gap 和传入 gap 会同时留在 class 上。
 */
export function NavList({
    items,
    variant = 'primary',
    className,
    itemMotion,
}: {
    items: NavItem[];
    variant?: 'primary' | 'sub';
    className?: string;
    itemMotion?: { gap: number; exitingTo?: string; onExitComplete: () => void };
}) {
    const reduce = useReducedMotion();
    const Row = itemMotion ? AnimatedSidebarMenuItem : 'li';

    return (
        <SharedLayoutBg
            as="ul"
            inset={0}
            style={itemMotion && { rowGap: itemMotion.gap }}
            pillClassName="rounded-lg bg-[var(--nav-highlight)]"
            className={cn('m-0 list-none p-0', className)}>
            {items.map((item) => {
                const exit = itemMotion?.exitingTo === item.to ? itemMotion : undefined;
                return (
                    <Row
                        key={item.to}
                        className={cn('group/nav-item', exit && 'pointer-events-none overflow-clip')}
                        inert={exit ? true : undefined}
                        {...(exit && {
                            animate: {
                                height: 0,
                                marginBottom: items.length > 1 ? -exit.gap : 0,
                                opacity: 0,
                                transition: reduce
                                    ? { duration: 0 }
                                    : { ...ROW_COLLAPSE, opacity: { duration: 0.13, ease: EASE_OUT } },
                            },
                            onAnimationComplete: exit.onExitComplete,
                        })}>
                        <NavigateBar {...item} variant={variant} hoverSurface="list" />
                        {item.action && <div className="absolute inset-y-0 right-2 flex items-center">{item.action}</div>}
                    </Row>
                );
            })}
        </SharedLayoutBg>
    );
}
