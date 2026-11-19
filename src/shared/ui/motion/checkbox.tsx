// beUI registry · checkbox · https://beui.dev/r/checkbox.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useId } from 'react';
import { EASE_OUT, SPRING_PRESS } from '@/lib/ease.ts';
import { useMessages } from '@/lib/i18n.tsx';
import { cn } from '@/lib/utils.ts';

/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const checkboxMessages = {
    checked: 'Selected',
    indeterminate: 'Partially selected',
};

export type CheckboxMessages = typeof checkboxMessages;

const CHECK_PATH = 'M5 13l4 4L19 7';
const INDETERMINATE_PATH = 'M6 12h12';

export interface CheckboxProps {
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    disabled?: boolean;
    indeterminate?: boolean;
    label?: string;
    /** Supporting text under the label, announced as the description rather than the name. */
    description?: string;
    className?: string;
    id?: string;
    'aria-label'?: string;
    /** Associates an external message (e.g. a form error) with the control. */
    'aria-describedby'?: string;
    /** Override any built-in string. */
    labels?: Partial<CheckboxMessages>;
}

export function Checkbox({
    checked,
    onCheckedChange,
    disabled,
    indeterminate,
    label,
    description,
    className,
    id: idProp,
    'aria-label': ariaLabel,
    'aria-describedby': ariaDescribedBy,
    labels,
}: CheckboxProps) {
    const t = useMessages('checkbox', checkboxMessages, labels);
    const autoId = useId();
    const id = idProp ?? autoId;
    const reduce = useReducedMotion();
    const showMark = checked || indeterminate;
    const path = indeterminate ? INDETERMINATE_PATH : CHECK_PATH;
    const descriptionId = description ? `${id}-description` : undefined;
    // The wrapping <label> would fold the description into the name, so name from the label text alone.
    const labelId = description && label && !ariaLabel ? `${id}-label` : undefined;
    const describedBy = [ariaDescribedBy, descriptionId].filter(Boolean).join(' ') || undefined;

    return (
        <label
            htmlFor={id}
            className={cn(
                'inline-flex gap-3',
                description ? 'items-start' : 'items-center',
                disabled ? 'cursor-not-allowed' : 'cursor-pointer',
                className,
            )}>
            <motion.button
                id={id}
                type="button"
                role="checkbox"
                aria-checked={indeterminate ? 'mixed' : checked}
                aria-label={ariaLabel}
                aria-labelledby={labelId}
                aria-describedby={describedBy}
                disabled={disabled}
                onClick={() => !disabled && onCheckedChange(!checked)}
                whileTap={reduce || disabled ? undefined : { scale: 0.92 }}
                transition={SPRING_PRESS}
                data-state={checked ? 'checked' : indeterminate ? 'indeterminate' : 'unchecked'}
                className={cn(
                    'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 outline-none transition-colors duration-200',
                    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                    'disabled:cursor-not-allowed disabled:opacity-60',
                    showMark
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-muted-foreground/50 bg-background hover:border-muted-foreground',
                )}>
                <AnimatePresence initial={false}>
                    {showMark ? (
                        <motion.svg
                            key={indeterminate ? 'indeterminate' : 'checked'}
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={3}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            initial={reduce ? { opacity: 1 } : { opacity: 0, scale: 0.5 }}
                            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
                            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.5, filter: 'blur(4px)' }}
                            transition={reduce ? { duration: 0 } : { duration: 0.16, ease: EASE_OUT }}
                            aria-hidden>
                            <title>{t(indeterminate ? 'indeterminate' : 'checked')}</title>
                            <motion.path
                                d={path}
                                initial={reduce ? { pathLength: 1 } : { pathLength: 0 }}
                                animate={{ pathLength: 1 }}
                                transition={
                                    reduce
                                        ? { duration: 0 }
                                        : {
                                              duration: indeterminate ? 0.2 : 0.3,
                                              ease: EASE_OUT,
                                              delay: 0.04,
                                          }
                                }
                            />
                        </motion.svg>
                    ) : null}
                </AnimatePresence>
            </motion.button>
            {label || description ? (
                <span className={cn('flex min-w-0 flex-col gap-0.5 select-none', disabled && 'opacity-60')}>
                    {label ? (
                        <span
                            id={labelId}
                            // Geist sits low in a 20px line; a 16px line lifts the text onto the control.
                            className={cn('text-sm text-foreground', description && 'leading-4')}>
                            {label}
                        </span>
                    ) : null}
                    {description ? (
                        <span id={descriptionId} className="text-xs text-muted-foreground">
                            {description}
                        </span>
                    ) : null}
                </span>
            ) : null}
        </label>
    );
}
