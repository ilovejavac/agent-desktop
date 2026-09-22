import {createBrowserRouter, createHashRouter, type RouteObject} from "react-router-dom";
import {AppLayout} from "@/widgets/app-layout";
// 页面路由由 vite-plugin-pages 按 src/pages 的文件树生成（平铺文件 → /xx）
import routes from "~react-pages";

/**
 * 独立页面：**不套** AppLayout（左侧导航）的路径，单独配置在这里。
 * 其余所有页面都会自动成为 AppLayout 的子路由，渲染在它的 <Outlet /> 里。
 * 路径写法与文件位置一致：src/pages/login/index.tsx → "/login"
 */
export const standalonePaths = new Set<string>(["/login"]);

/** 插件生成的 path 有的带前导斜杠（index 是 "/"）有的不带（如 "login"），统一规范化再比较 */
const pathOf = (route: RouteObject) =>
    route.path?.startsWith("/") ? route.path : `/${route.path ?? ""}`;

const isStandalone = (route: RouteObject) => standalonePaths.has(pathOf(route));

/**
 * 可直接使用的路由表。
 *
 * 关键：下面这个布局路由**没有 path** —— 只给 Component + children，不占用任何路径段，
 * 所以子页面依旧是 /、/xx，而不会变成 /home/xx。
 * （这里用 Component 而不是 <AppLayout />，因为本文件是 .ts，写不了 JSX。）
 */
const routeObjects: RouteObject[] = [
    // 独立页面：无导航外壳
    ...routes.filter(isStandalone),
    // 其余页面：共用导航外壳
    {Component: AppLayout, children: routes.filter((route) => !isStandalone(route))},
];

/**
 * 桌面壳打包后从 `file://.../app.asar/dist/index.html` 加载页面，此时：
 *   - location.pathname 是 asar 里的文件路径，匹配不到 "/"，首页会落到 [...all] 的 404；
 *   - pushState 出来的 `file:///login` 磁盘上不存在，一旦重新加载就是 ERR_FILE_NOT_FOUND。
 * 所以 file:// 下换成 hash 路由（桌面端看不到地址栏，用户无感），
 * web 预览与 web 部署（http/https）继续用 browser 路由，URL 保持干净。
 */
const isFileProtocol = window.location.protocol === "file:";

export const router = isFileProtocol
    ? createHashRouter(routeObjects)
    : createBrowserRouter(routeObjects);
