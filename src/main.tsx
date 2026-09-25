import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";

import "uno.css";
import "@/app/global.css"
// i18n 是副作用式初始化：必须在任何组件调用 t() 之前 import
import i18n from "@/shared/lib/i18n/index.ts";
import {router} from "@/app/routes";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      {/* 非 index 页面是懒加载的，所以这里需要 Suspense 边界 */}
      <Suspense fallback={<div className="p-8 text-center opacity-60">{i18n.t("common.loading")}</div>}>
        <RouterProvider router={router} />
      </Suspense>
    </MotionConfig>
  </StrictMode>,
);
