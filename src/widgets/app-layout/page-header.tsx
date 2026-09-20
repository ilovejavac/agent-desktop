import { type ReactNode } from "react";

/** A page-owned header rendered inside the main content outlet. */
export function PageHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 -mx-3 flex h-12 border-b border-gray-200 items-center gap-3 bg-[#fbfbfb]/85 px-3 backdrop-blur">
      <h1 className="select-none text-sm font-600">{title}</h1>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  );
}
