// beUI registry · color-selector · https://beui.dev/r/color-selector.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { arc, LayoutGroup, motion, type Transition, useReducedMotion } from 'motion/react';
import { type ComponentPropsWithRef, createContext, useContext, useId, useState } from 'react';
import { SPRING_LAYOUT, SPRING_PRESS } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';

// The selection ring hops to the next swatch over a low arc instead of
// sliding. arc() bends with distance (apex at half of strength x distance):
// ~6px to a neighbour, under 40px across a row of eight. Automatic direction
// puts a horizontal bulge below the row; a negative strength mirrors it above
// in both directions of travel.
const SELECTION_HOP: Transition = {
    ...SPRING_LAYOUT,
    layout: { ...SPRING_LAYOUT, path: arc({ strength: -0.2 }) },
};

type ColorSelectorContextValue = {
    value: string;
    select: (value: string) => void;
    name: string;
    disabled: boolean;
    required: boolean;
    form?: string;
};

const ColorSelectorContext = createContext<ColorSelectorContextValue | null>(null);

export interface ColorSelectorProps extends Omit<ComponentPropsWithRef<'fieldset'>, 'onChange' | 'defaultValue'> {
    value?: string;
    defaultValue?: string;
    onValueChange?: (value: string) => void;
    /** The radio group name used in form submission. Generated when omitted. */
    name?: string;
    required?: boolean;
}

/** A single color choice. Give it a ColorSelectorLabel or an aria-label. */
export function ColorSelector({
    value,
    defaultValue = '',
    onValueChange,
    name,
    disabled = false,
    required = false,
    form,
    className,
    children,
    ...props
}: ColorSelectorProps) {
    const id = useId();
    const [internal, setInternal] = useState(defaultValue);
    const current = value ?? internal;
    return (
        <ColorSelectorContext.Provider
            value={{
                value: current,
                select: (next) => {
                    if (next === current) return;
                    if (value === undefined) setInternal(next);
                    onValueChange?.(next);
                },
                name: name ?? id,
                disabled,
                required,
                form,
            }}>
            <fieldset {...props} disabled={disabled} form={form} className={cn('min-w-0 border-0 p-0', className)}>
                <LayoutGroup id={id}>{children}</LayoutGroup>
            </fieldset>
        </ColorSelectorContext.Provider>
    );
}

export type ColorSelectorLabelProps = ComponentPropsWithRef<'legend'>;

export function ColorSelectorLabel({ className, ...props }: ColorSelectorLabelProps) {
    return <legend {...props} className={cn('mb-3 p-0 text-sm font-medium text-muted-foreground', className)} />;
}

export type ColorSelectorListProps = ComponentPropsWithRef<'div'>;

export function ColorSelectorList({ className, ...props }: ColorSelectorListProps) {
    return <div {...props} className={cn('flex flex-wrap items-center gap-3 p-1', className)} />;
}

export interface ColorSelectorItemProps extends Omit<
    ComponentPropsWithRef<'input'>,
    'type' | 'value' | 'defaultValue' | 'checked' | 'defaultChecked' | 'name' | 'children' | 'size'
> {
    value: string;
    /** Any CSS color, including a custom property. */
    color: string;
    /** Accessible color name; selection never relies on color alone. */
    label: string;
    /** Applied to the visible swatch surface. */
    className?: string;
}

export function ColorSelectorItem({ value, color, label, disabled = false, className, style, onChange, ...props }: ColorSelectorItemProps) {
    const context = useContext(ColorSelectorContext);
    const reduce = useReducedMotion();
    if (!context) throw new Error('ColorSelectorItem must be used within ColorSelector');
    const selected = context.value === value;
    const unavailable = disabled || context.disabled;
    return (
        <motion.label
            tabIndex={-1}
            whileTap={reduce || unavailable ? undefined : { scale: 0.94 }}
            transition={SPRING_PRESS}
            className={cn('relative inline-flex shrink-0 rounded-full', unavailable ? 'cursor-not-allowed opacity-40' : 'cursor-pointer')}>
            <input
                {...props}
                type="radio"
                name={context.name}
                value={value}
                checked={selected}
                disabled={unavailable}
                required={context.required}
                form={context.form}
                aria-label={label}
                onChange={(event) => {
                    onChange?.(event);
                    if (!event.defaultPrevented) context.select(value);
                }}
                className="peer sr-only"
            />
            <span
                aria-hidden="true"
                style={style}
                className={cn(
                    'relative flex size-11 items-center justify-center rounded-full border border-foreground/10 bg-muted/60',
                    'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-foreground',
                    className,
                )}>
                {selected && (
                    <motion.span
                        layoutId={reduce ? undefined : 'color-selection'}
                        initial={false}
                        transition={SELECTION_HOP}
                        className="pointer-events-none absolute -inset-1 rounded-full border-2"
                        style={{ borderColor: `color-mix(in srgb, ${color} 65%, transparent)` }}
                    />
                )}
                <span className="size-5 rounded-full border border-black/5" style={{ backgroundColor: color }} />
            </span>
        </motion.label>
    );
}
