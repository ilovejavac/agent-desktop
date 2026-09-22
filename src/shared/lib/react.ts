import type { ComponentProps, ElementType } from "react";
import type { HTMLMotionProps, HTMLElements } from "motion/react";

/**
 * React 允许在 JSX 上写任意 `data-*`（`<div data-slot="nav" />` 合法），
 * 但 `ComponentProps<"div">` 的**类型**里并不含这些键 —— 直接 `Omit` 会把这部分
 * 能力一起丢掉，`data-testid` / `data-slot` 全都传不进来（实测 tsc 报 TS2353）。
 *
 * 所以补一个只匹配 `data-` 前缀的索引签名。它不会放宽拼写检查：
 * 把 `className` 之类写成别的名字依然会被报出来。
 */
export type DataAttributes = {
  [K in `data-${string}`]?: string | number | boolean | undefined;
};

/**
 * 取某个元素的 props，去掉 `children`，保留 `data-*`。
 *
 * 为什么去掉 children：组件内部布局该由组件自己决定。调用方塞 children
 * 会把内部结构顶掉，而且事件处理器、ref 都指向了错误的节点 —— 这跟
 * `cn()` 里说的"className 覆盖"是同一类问题，见 `@/shared/lib/cn.ts`。
 *
 * 用 `ElementType` 而不是 `JSX.IntrinsicElements`：React 19 移除了全局 `JSX`
 * 命名空间（现在是 `React.JSX`），走 ElementType 就不用在两种写法间纠结。
 *
 * 用法：
 *
 *     type ChatWindowProps = PropsOf<"div">
 *
 *     export function ChatWindow({ className, ...rest }: ChatWindowProps) {
 *         return <div {...rest} className={cn("min-h-0", className)} />
 *     }
 *
 * 组件确实需要 children 时，直接用 `ComponentProps<T>`，别用这个。
 */
export type Props<T extends ElementType> = Omit<ComponentProps<T>, "children"> &
  DataAttributes;

/**
 * 用 `U` 覆盖 `T` 里的同名字段，其余字段保留。
 *
 * 为什么需要它：`A & B` 是**取交集，不是覆盖**。想改掉原生 props 里已有的字段时，
 * 直接用 `&` 会得到一个"两个签名都得满足"的类型（函数字段表现为重载），结果谁都赋不进去：
 *
 *     type P = PropsOf<"div"> & { onChange: (v: string) => void }
 *     const b: P = { onChange: (v: string) => v.toUpperCase() }
 *     // TS2322: Type '(v: string) => string' is not assignable to type
 *     //   'ChangeEventHandler<HTMLDivElement, Element> & ((v: string) => void)'
 *
 * 先用 Omit 摘掉原字段再交叉就对了：
 *
 *     type P = Override<PropsOf<"div">, { onChange: (v: string) => void }>
 *
 * 只是**追加**新字段的话不需要它，直接 `&` 就行：
 *
 *     type ChatWindowProps = PropsOf<"div"> & { session: string }
 */
export type Override<T, U> = Omit<T, keyof U> & U;

/**
 * `motion` 组件版的 `PropsOf`，用于 `motion.div` / `motion.button` 这类组件。
 *
 * motion 侧对应的类型叫 `HTMLMotionProps<Tag>`，定义等价于：
 *
 *     type AttributesWithoutMotionProps<A> = { [K in Exclude<keyof A, keyof MotionProps>]?: A[K] }
 *     type HTMLMotionProps<Tag extends keyof HTMLElements> =
 *         AttributesWithoutMotionProps<JSX.IntrinsicElements[Tag]> & MotionProps
 *
 * 注意几件实测确认过的事：
 *
 * 1. 它保留原生属性（`className` / `id` / `onClick` / `aria-*`），并额外加上
 *    `animate` / `whileHover` / `initial` / `transition` / `layout` 等 motion 属性。
 * 2. 它**带 `children`** —— `MotionProps` 里自己声明了一份
 *    （`ReactNode | MotionValueNumber | MotionValueString`），并把原生那份从
 *    `AttributesWithoutMotionProps` 里排除掉了。所以要去掉得显式 Omit。
 * 3. `style` 被 `MotionProps` 覆盖成 `MotionStyle`（支持 `MotionValue`），
 *    跟原生 `CSSProperties` 不兼容，这是有意为之。
 * 4. 和 `ComponentProps<"div">` 一样**会丢 `data-*`**，所以同样补 `DataAttributes`。
 *
 * `Tag` 只能取 `HTMLElements` 里的键（motion 自己那份 HTML 标签表，不含 SVG）。
 * SVG 元素用 motion 导出的 `SVGMotionProps<T>`，它收的是元素接口而不是标签名。
 *
 * 用法：
 *
 *     type SheetProps = MotionPropsOf<"div">
 *
 *     export function Sheet({ className, ...rest }: SheetProps) {
 *         return <motion.div {...rest} className={cn("rounded-lg", className)} />
 *     }
 */
export type MotionProps<T extends keyof HTMLElements> = Omit<
  HTMLMotionProps<T>,
  "children"
> &
  DataAttributes;
