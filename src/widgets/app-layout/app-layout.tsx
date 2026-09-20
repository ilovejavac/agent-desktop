import { LayoutSlotProvider } from "./slots.tsx";
import { Sidebar } from "./sidebar";

export function AppLayout() {
  return (
    <LayoutSlotProvider>
      <div className="flex h-screen bg-gray-100">
        <Sidebar />

        {/* 内容区是唯一的滚动容器，页面自己的 PageHeader 才能 sticky。 */}
        <section className="bg-[#fbfbfb] px-3 my-2 mr-2 rounded-lg shadow flex-1 overflow-y-auto">
          <Outlet />
        </section>
      </div>
    </LayoutSlotProvider>
  );
}
