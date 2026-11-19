/**
 * className 合并工具。
 *
 * 只做三件事：**展平 → 过滤假值 → 去重**。
 * 明确**不做样式冲突消解**（merge），原因见下。
 *
 * ## 为什么不做冲突消解
 *
 * UnoCSS 生成 CSS 时按自己的规则顺序重排，完全无视 class 的书写顺序。实测（unocss 66.10.5）：
 *
 *     "bg-red-50 bg-blue-500"  ->  .bg-blue-500{}  .bg-red-50{}
 *     "bg-blue-500 bg-red-50"  ->  .bg-blue-500{}  .bg-red-50{}   // 一模一样
 *
 * 两者产出的 CSS 完全相同，后者胜 → `bg-red-50` 永远赢。
 * 也就是说"后面写的覆盖前面写的"在这里根本不成立，写进去只是假象。
 *
 * 所以需要真正的覆盖语义时，**显式暴露具名 prop**，不要往 className 里塞：
 *
 *     <ChatView className="h-full" paneClassName="bg-white" />   // ✅
 *     <ChatView className="bg-white" />                          // ❌ 静默无效
 *
 * 如果确实要 merge 语义，装 `tailwind-merge` 后把 `cn` 改成：
 *
 *     import { twMerge } from "tailwind-merge"
 *     export function cn(...inputs: ClassValue[]): string {
 *         return twMerge(flattenAndDedupe(inputs))
 *     }
 *
 * 注意它按 Tailwind 类名规则解析，不认 UnoCSS 特有能力
 * （`ml-4px`、variant group、shortcuts、`i-*` 图标），当启发式用。
 *
 * ## 用法
 *
 *     cn("flex justify-center", className)
 *     cn([], "", className)
 *     cn("px-3", ["py-1", ["text-sm"]], { "opacity-50": disabled }, className)
 */

/** 可接受的输入形态，与 clsx 对齐 —— 以后想换 clsx / tailwind-merge 不用改调用点。 */
export type ClassValue = string | number | bigint | false | null | undefined | readonly ClassValue[] | Readonly<Record<string, unknown>>;

function flatten(value: ClassValue, out: string[]): void {
    // 顺手挡掉 "" / 0 / false / null / undefined
    if (!value) return;

    if (typeof value === 'string') {
        out.push(value);
        return;
    }

    if (typeof value === 'number' || typeof value === 'bigint') {
        out.push(String(value));
        return;
    }

    if (Array.isArray(value)) {
        for (const item of value as readonly ClassValue[]) flatten(item, out);
        return;
    }

    // 走到这里只可能是对象形式：{ "bg-red-500": isActive }
    // （TS 的 Array.isArray 不会把 readonly ClassValue[] 从否定分支里摘掉，所以显式收窄）
    const record = value as Readonly<Record<string, unknown>>;
    for (const [key, enabled] of Object.entries(record)) {
        if (enabled) out.push(key);
    }
}

/**
 * 合并 className。支持字符串、数组（可嵌套）、条件和假值。
 * 返回已去重的空格分隔字符串，非字符串入参请勿传 `true`。
 */
export function cn(...inputs: ClassValue[]): string {
    const parts: string[] = [];
    for (const input of inputs) flatten(input, parts);

    // token 级去重：保留首次出现的位置（Set 保序）。
    // 对 UnoCSS 无副作用 —— 它本来就在生成期去重，且 CSS 输出顺序与书写顺序无关，
    // 这里只是让 DOM 上的 class 属性干净一点。
    const seen = new Set<string>();
    const out: string[] = [];
    for (const part of parts) {
        for (const token of part.split(/\s+/)) {
            if (token && !seen.has(token)) {
                seen.add(token);
                out.push(token);
            }
        }
    }

    return out.join(' ');
}
