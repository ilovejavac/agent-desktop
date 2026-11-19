/**
 * 语言切换控件。
 *
 * 默认是「跟随系统语言」：没有手动选过就不写 localStorage，每次启动按 navigator 决定。
 * 一旦用户点了某个语言，就写进 localStorage 并一直沿用 —— 想回到跟随系统点「跟随系统」。
 *
 * 语言名称用 LOCALE_LABELS（「简体中文」/「English」），不走 t()：
 * 语言的名字应该用该语言自己写，中文界面下 English 选项也该是 English。
 */
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/cn.ts';
import { useLocale } from '@/shared/lib/i18n/index.ts';
import { Button } from '@/shared/ui/motion/button/base.tsx';

export interface LocaleSwitcherProps {
    className?: string;
}

export function LocaleSwitcher({ className }: LocaleSwitcherProps) {
    const { t } = useTranslation();
    const { locale, locales, labels, isManual, setLocale, followSystem } = useLocale();

    return (
        <div className={cn('flex flex-col gap-2', className)}>
            <div className="flex flex-wrap items-center gap-1.5">
                {locales.map((item) => {
                    const active = isManual && item === locale;
                    return (
                        <Button key={item} variant={active ? 'primary' : 'outline'} onClick={() => setLocale(item)}>
                            {labels[item]}
                        </Button>
                    );
                })}
            </div>

            <button
                type="button"
                onClick={followSystem}
                disabled={!isManual}
                className={cn(
                    'w-fit rounded-lg px-2 py-1 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                    isManual ? 'text-muted-foreground hover:bg-muted hover:text-foreground' : 'cursor-default text-muted-foreground/55',
                )}>
                {t('common.followSystem')}
            </button>
        </div>
    );
}
