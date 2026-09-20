import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";

import "uno.css";
import "@/app/global.css"
import {router} from "@/app/routes";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      {/* 非 index 页面是懒加载的，所以这里需要 Suspense 边界 */}
      <Suspense fallback={<div className="p-8 text-center opacity-60">Loading…</div>}>
        <RouterProvider router={router} />
      </Suspense>
    </MotionConfig>
  </StrictMode>,
);
