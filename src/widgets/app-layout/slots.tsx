import { type ReactNode, createContext, useCallback, useContext, useState } from "react";
import { createPortal } from "react-dom";

/**
 * The nav slot lets a section layout route render JSX into the AppLayout sidebar.
 * There is exactly one slot (the sidebar target), so it is not named.
 * The provider/target/portal mechanism is intentionally kept separate from layout composition.
 */
type Register = (el: HTMLElement | null) => void;

const RegisterContext = createContext<Register | null>(null);
const TargetContext = createContext<HTMLElement | null>(null);

export function NavSlotProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  const register = useCallback<Register>((el) => {
    // 同一个节点不重复 setState，否则 ref 回调会引发无限重渲染。
    setTarget((prev) => (prev === el ? prev : el));
  }, []);

  return (
    <RegisterContext.Provider value={register}>
      <TargetContext.Provider value={target}>{children}</TargetContext.Provider>
    </RegisterContext.Provider>
  );
}

/** 侧边栏导航槽位的挂载点：没有内容时高度为 0，不占布局。 */
export function NavTarget({ className }: { className?: string }) {
  const register = useContext(RegisterContext);

  return <div ref={register} data-slot="nav" className={className} />;
}

/** 页面里的内容源：把 children 投递到 NavTarget 上。 */
export function NavSlot({ children }: { children: ReactNode }) {
  const register = useContext(RegisterContext);
  const target = useContext(TargetContext);

  // 不在 AppLayout 里（如 /login 这类独立页面）：就地渲染，避免内容静默消失。
  if (!register) return <>{children}</>;
  // 挂载点这一帧还没注册好，下一帧就有。
  if (!target) return null;

  return createPortal(children, target);
}
