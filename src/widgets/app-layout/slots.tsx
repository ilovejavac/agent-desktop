import { type ReactNode, createContext, useCallback, useContext, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Named slots let a route-owned page render JSX into a fixed AppLayout target.
 * The provider/target/portal mechanism is intentionally kept separate from layout composition.
 */
type Register = (name: string, el: HTMLElement | null) => void;

const RegisterContext = createContext<Register | null>(null);
const SlotsContext = createContext<Record<string, HTMLElement | null>>({});

export function LayoutSlotProvider({ children }: { children: ReactNode }) {
  const [slots, setSlots] = useState<Record<string, HTMLElement | null>>({});

  const register = useCallback<Register>((name, el) => {
    // 同一个节点不重复 setState，否则 ref 回调会引发无限重渲染。
    setSlots((prev) => (prev[name] === el ? prev : { ...prev, [name]: el }));
  }, []);

  return (
    <RegisterContext.Provider value={register}>
      <SlotsContext.Provider value={slots}>{children}</SlotsContext.Provider>
    </RegisterContext.Provider>
  );
}

/** 外壳里的挂载点：没有内容时高度为 0，不占布局。 */
export function SlotTarget({ name, className }: { name: string; className?: string }) {
  const register = useContext(RegisterContext);
  const ref = useCallback(
    (el: HTMLDivElement | null) => register?.(name, el),
    [register, name],
  );

  return <div ref={ref} data-slot={name} className={className} />;
}

export function LayoutSlot({ name, children }: { name: string; children: ReactNode }) {
  const register = useContext(RegisterContext);
  const slots = useContext(SlotsContext);

  // 不在 AppLayout 里（如 /login 这类独立页面）：就地渲染，避免内容静默消失。
  if (!register) return <>{children}</>;
  // 挂载点这一帧还没注册好，下一帧就有。
  if (!slots[name]) return null;

  return createPortal(children, slots[name]);
}
