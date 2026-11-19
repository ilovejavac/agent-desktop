// beUI registry · marquee · https://beui.dev/r/marquee.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { Children, type ReactNode } from 'react';
import { cn } from '@/lib/utils.ts';

export interface MarqueeProps {
    children: ReactNode;
    direction?: 'left' | 'right' | 'up' | 'down';
    speed?: number;
    pauseOnHover?: boolean;
    gap?: string;
    className?: string;
    fade?: boolean;
}

export function Marquee({
    children,
    direction = 'left',
    speed = 30,
    pauseOnHover = true,
    gap = '1rem',
    className,
    fade = true,
}: MarqueeProps) {
    const vertical = direction === 'up' || direction === 'down';
    const reverse = direction === 'right' || direction === 'down';
    const items = Children.toArray(children);

    return (
        <div
            className={cn(
                'group relative flex overflow-hidden',
                vertical ? 'flex-col' : 'flex-row',
                fade && !vertical && '[mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]',
                fade && vertical && '[mask-image:linear-gradient(to_bottom,transparent,black_12%,black_88%,transparent)]',
                className,
            )}
            // gap on the wrapper too, so the seam between the two tracks matches the
            // spacing between items and the loop stays even.
            style={{ '--gap': gap, gap } as React.CSSProperties}>
            {[0, 1].map((dup) => (
                <div
                    key={dup}
                    aria-hidden={dup === 1}
                    inert={dup === 1}
                    style={{
                        animationDuration: `${speed}s`,
                        animationDirection: reverse ? 'reverse' : 'normal',
                        gap,
                    }}
                    className={cn(
                        'flex shrink-0 items-center',
                        vertical ? 'flex-col animate-marquee-vertical' : 'flex-row animate-marquee',
                        pauseOnHover && 'group-hover:[animation-play-state:paused]',
                    )}>
                    {items.map((child, i) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: Marquee duplicates static child slots; item order is not mutated.
                        <div key={i} className="shrink-0">
                            {child}
                        </div>
                    ))}
                </div>
            ))}
        </div>
    );
}
