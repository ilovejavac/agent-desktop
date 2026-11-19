import { createContext, type ReactNode, useCallback, useContext, useState } from 'react';
import { createPortal } from 'react-dom';

/** 供布局挂载点与页面内容源共用的注册和 Portal 机制。 */
export function createPortalSlots<Name extends string>() {
    type Register = (name: Name, element: HTMLElement | null) => void;
    type Targets = Partial<Record<Name, HTMLElement | null>>;

    const RegisterContext = createContext<Register | null>(null);
    const TargetsContext = createContext<Targets | null>(null);

    function Provider({ children }: { children: ReactNode }) {
        const [targets, setTargets] = useState<Targets>({});
        const register = useCallback<Register>((name, element) => {
            // 同一节点不重复更新，避免 ref 回调造成无意义的重渲染。
            setTargets((previous) => (previous[name] === element ? previous : { ...previous, [name]: element }));
        }, []);

        return (
            <RegisterContext.Provider value={register}>
                <TargetsContext.Provider value={targets}>{children}</TargetsContext.Provider>
            </RegisterContext.Provider>
        );
    }

    function Target({ name, className }: { name: Name; className?: string }) {
        const register = useContext(RegisterContext);
        const ref = useCallback(
            (element: HTMLDivElement | null) => {
                register?.(name, element);
            },
            [name, register],
        );

        return <div ref={ref} data-slot={name} className={className} />;
    }

    function Slot({ name, children, renderWithoutProvider = false }: { name: Name; children: ReactNode; renderWithoutProvider?: boolean }) {
        const register = useContext(RegisterContext);
        const target = useContext(TargetsContext)?.[name];
        if (!register) return renderWithoutProvider ? <>{children}</> : null;
        return target ? createPortal(children, target) : null;
    }

    return { Provider, Target, Slot };
}
