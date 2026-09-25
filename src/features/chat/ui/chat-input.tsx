import { useEffect, useState } from "react";

import { desktop, isDesktop } from "@/shared/lib/ipc.ts";

/**
 * ⚠️ 组件**不能**写成 `async function`。
 *
 * React 19 里 async 函数组件是无效的：它返回 Promise，React 会认为这个组件
 * "挂在了一个未缓存的 promise 上"，于是反复重试渲染，最近的 Suspense 边界
 * （src/main.tsx 里的「加载中」）永远不结束 —— 表现就是刷新后卡在加载中、
 * 控制台刷 "A component was suspended by an uncached promise"。
 *
 * 异步数据一律走 useEffect + useState：
 *   1. effect 里发起调用（不阻塞渲染，首屏先出来）
 *   2. 回调里 setState，回来时组件可能已卸载，用 alive 挡一下
 */
export function ChatInput() {
    const [pong, setPong] = useState<string | null>(null);

    useEffect(() => {
        let alive = true;
        void desktop.app.ping().then(
            (value) => {
                if (alive) setPong(value);
            },
            () => {
                // 浏览器预览（bun run dev）没有桌面壳，忽略即可
            },
        );
        return () => {
            alive = false;
        };
    }, []);

    return <>{isDesktop ? (pong ?? "…") : "web"}</>;
}
