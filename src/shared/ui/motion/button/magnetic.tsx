// beUI registry · registry:components/motion/button/magnetic.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { forwardRef } from 'react';
import { Magnetic } from '@/shared/ui/motion/magnetic.tsx';
import { Button, type ButtonProps } from '@/shared/ui/motion/button/base.tsx';

export interface MagneticButtonProps extends ButtonProps {
    /** Magnetic pull strength. Default 0.25. */
    strength?: number;
    /** Class applied to the magnetic wrapper. */
    magneticClassName?: string;
}

export const MagneticButton = forwardRef<HTMLButtonElement, MagneticButtonProps>(function MagneticButton(
    { strength = 0.25, magneticClassName, children, ...rest },
    ref,
) {
    return (
        <Magnetic strength={strength} className={magneticClassName}>
            <Button ref={ref} {...rest}>
                {children}
            </Button>
        </Magnetic>
    );
});
