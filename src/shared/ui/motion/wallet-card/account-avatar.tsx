// beUI registry · registry:components/motion/wallet-card/account-avatar.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { cn } from '@/lib/utils.ts';
import type { WalletAccount } from '@/shared/ui/motion/wallet-card/types.ts';
import { diceBearGlassUrl } from '@/shared/ui/motion/wallet-card/utils.ts';

export function AccountAvatar({ account, className }: { account: WalletAccount; className?: string }) {
    if (account.avatar) return <>{account.avatar}</>;
    return (
        // biome-ignore lint/performance/noImgElement: remote DiceBear SVG, no next/image benefit
        <img
            src={diceBearGlassUrl(account.id || account.address)}
            alt={account.name}
            className={cn('h-7 w-7 shrink-0 rounded-full bg-muted', className)}
        />
    );
}
