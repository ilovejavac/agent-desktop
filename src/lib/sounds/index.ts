// beUI registry · registry:lib/sounds/index.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
// Every beUI sound in one import. Install single sounds to ship only what you use.

export { SoundProvider, useSound, useSoundSettings } from "@/lib/sound.tsx";
export { bellSound } from "@/lib/sounds/bell.ts";
export { bubbleSound } from "@/lib/sounds/bubble.ts";
export { burstSound } from "@/lib/sounds/burst.ts";
export { buzzSound } from "@/lib/sounds/buzz.ts";
export { cameraSound } from "@/lib/sounds/camera.ts";
export { checkSound } from "@/lib/sounds/check.ts";
export { chimeSound } from "@/lib/sounds/chime.ts";
export { closeSound } from "@/lib/sounds/close.ts";
export { coinSound } from "@/lib/sounds/coin.ts";
export { collapseSound } from "@/lib/sounds/collapse.ts";
export { connectSound } from "@/lib/sounds/connect.ts";
export { copySound } from "@/lib/sounds/copy.ts";
export { deleteSound } from "@/lib/sounds/delete.ts";
export { disconnectSound } from "@/lib/sounds/disconnect.ts";
export { dismissSound } from "@/lib/sounds/dismiss.ts";
export { dockSound } from "@/lib/sounds/dock.ts";
export { dropSound } from "@/lib/sounds/drop.ts";
export * from "@/lib/sounds/engine.ts";
export { errorSound } from "@/lib/sounds/error.ts";
export { expandSound } from "@/lib/sounds/expand.ts";
export { heartSound } from "@/lib/sounds/heart.ts";
export { liftSound } from "@/lib/sounds/lift.ts";
export { lockSound } from "@/lib/sounds/lock.ts";
export { navigateSound } from "@/lib/sounds/navigate.ts";
export { notifySound } from "@/lib/sounds/notify.ts";
export { openSound } from "@/lib/sounds/open.ts";
export { pingSound } from "@/lib/sounds/ping.ts";
export { popSound } from "@/lib/sounds/pop.ts";
export { pressSound } from "@/lib/sounds/press.ts";
export { receiveSound } from "@/lib/sounds/receive.ts";
export { refreshSound } from "@/lib/sounds/refresh.ts";
export { revealSound } from "@/lib/sounds/reveal.ts";
export { selectSound } from "@/lib/sounds/select.ts";
export { sendSound } from "@/lib/sounds/send.ts";
export { shutterSound } from "@/lib/sounds/shutter.ts";
export { snapSound } from "@/lib/sounds/snap.ts";
export { starSound } from "@/lib/sounds/star.ts";
export { successSound } from "@/lib/sounds/success.ts";
export { swipeSound } from "@/lib/sounds/swipe.ts";
export { switchSound } from "@/lib/sounds/switch.ts";
export { tapSound } from "@/lib/sounds/tap.ts";
export { tickSound } from "@/lib/sounds/tick.ts";
export { timerSound } from "@/lib/sounds/timer.ts";
export { toggleOffSound, toggleOnSound } from "@/lib/sounds/toggle.ts";
export { trashSound } from "@/lib/sounds/trash.ts";
export { typeSound } from "@/lib/sounds/type.ts";
export { unlockSound } from "@/lib/sounds/unlock.ts";
export { warningSound } from "@/lib/sounds/warning.ts";
export { whisperSound } from "@/lib/sounds/whisper.ts";
