# beUI in wali-client

beUI 组件的安装与更新都在这套脚本里。
一句话概括： **beUI 没有 npm 包，唯一的安装形态就是把 registry 的源码写进仓库**，
所以这里用脚本代替 shadcn CLI 做这件事（CLI 要求 Tailwind + `components.json`，本项目是 UnoCSS）。

2026-11-18 已按 `--all` 安装官方公开 registry 的全部 **159 个 item**（121 个 component、38 个 block），
包含 motion、agents、charts。安装器自动下载源码，不需要逐个手工复制。
后续更新全量组件和校验都要带 `--all`；裸跑安装命令会恢复精简清单并清理清单外的未修改文件。
Pro 授权组件不属于这个公开 registry。

## 命令

```bash
bun run beui:list                              # 列出最新 registry 全部 item 与分组
bun run beui:install                           # 安装/更新默认清单 CORE_ITEMS（不在表里的会被删掉）
bun run beui:install -- --add dock,chat-app    # 默认清单 + 指定 item
bun run beui:install -- --only message,dock    # 只要这些
bun run beui:install -- --all                  # 安装/更新全部公开 item（当前 159 个）
bun run beui:check -- --all                    # 校验全量组件：本地改动 / 上游更新 / 文件缺失
bun run beui:install -- --force                # 覆盖本地改动与 local-overrides
```

* 默认清单在 `scripts/beui/install.ts` 的 `CORE_ITEMS`（40 个 item；含依赖闭包后实装 50 个）。
* **依赖闭包**：item 之间的 import 会递归拉齐（`message` 需要 message-bubble / message-scroller / use-dismiss…），
  所以实装集合 = 点名的 + 它们真正依赖的。
* **清单与哈希**：`scripts/beui/manifest.json` 记录每个 item 的上游 hash 与每个落盘文件的 hash。
  `beui:check` 靠它分辨「本地手改」与「上游更新」。
* **受保护文件**：`scripts/beui/local-overrides.json` 里列出的路径不会被脚本写入。
* **运行依赖**：本次全量安装补充了 `@floating-ui/dom`；脚本不会自动安装 npm 依赖，后续新增组件时仍需核对 registry 的
  `dependencies`。
* **语言库类型**：新增组件使用 ES2023 的 `findLast` / `findLastIndex` 与 `Intl.NumberFormat.roundingMode`，
  因此 `tsconfig.json` 的 `lib` 使用 ES2023（保留已有 ES2024.Promise），不改变编译 target。

## 落盘位置

| registry 路径          | 仓库路径                                                                   |
|------------------------|----------------------------------------------------------------------------|
| `components/motion/**` | `src/shared/ui/motion/**`                                                  |
| `components/agents/**` | `src/shared/ui/agents/**`                                                  |
| `components/charts/**` | `src/shared/ui/charts/**`                                                  |
| `lib/**`               | `src/lib/**`（`@/lib/*` 是 registry 组件的公共依赖树，别往这里放项目代码） |

每个生成的文件头都写了来源与「相对上游改了什么」。生成时只有这几处改写：

1. 删掉 Next.js 专用的 `"use client"`（否则 Rollup 会对每个文件发 `Module level directives` 警告）；
2. import 补显式 `.ts`/`.tsx` 后缀（本仓库约定），并把 `@/components/**` 改写成上表的路径；
3. Tailwind v4 的 CSS 变量简写 `x-(--v)` → `x-[--v]`（presetWind4 不认前者，实测）；
4. `-skew-x-N` / `-skew-y-N` → `skew-x--N` / `skew-y--N`（presetWind4 的负值写法不同，实测）；
5. 删掉上游首行 `// beui.dev/...` 注释（同一文件在不同 item 里就那一行不同，
   留着会让产物取决于「这次装了哪些 item」，`beui:check` 会因此误报）。

## Tailwind → UnoCSS：会有什么影响

有影响，但 **都不是 blocker**，而且只有三类，都已处理：

1. **语义色 token（必须手补，否则静默失效）**
   registry 组件写的是 `bg-background` / `text-muted-foreground` / `border-border` / `ring-ring`。
   Tailwind 项目里这些值来自 `:root` 的 CSS 变量 + `@theme inline`；本项目没有 Tailwind，
   所以必须两处一起补，缺一处就是「类名在、CSS 是空的」且不报错：
    * `src/app/global.css`：`:root` / `.dark` 里定义 shadcn 语义 token（`--background`、`--primary`…），
      以及 Tailwind v4 命名的别名 `--color-*`（registry 的任意值里会直接写 `var(--color-success)`）；
    * `uno.theme.ts`：把变量接到 UnoCSS 的 utility 名上（`theme.colors.primary = "var(--primary)"` 才有 `bg-primary`）。

2. **presetWind4 缺的少数写法**
    * `pointer-coarse:` / `pointer-fine:` / `any-pointer-*`（registry 用了 37 处）→ `uno.theme.ts` 里补了 UnoCSS variant；
    * `x-(--var)`、`-skew-x-N` → 安装脚本自动改写（见上）；
    * `transition-[mask-image]` → presetWind4 的 transition 规则先查 `theme.property`，而 `mask-image`
      不在 UnoCSS 的已知属性表里 → 在 `uno.theme.ts` 的 `theme.property` 里补一条；
    * `animate-marquee` → presetWind4 的 `animate-*` 从 `theme.animation.keyframes` 取 `@keyframes` 本体，
      所以 keyframes 写在 `uno.theme.ts` 而不是 `global.css`。

3. **CSS 是按「用到的」生成的**
   UnoCSS 的 Vite 插件在构建期只扫描 **模块图里真正 import 到的文件**。也就是说
   `src/shared/ui/motion/**` 里某个组件只要没有任何页面/模块 import 它，它的类名就不会出现在产物 CSS 里 ——
   这是想要的行为（tree-shaking），但排查时要知道： **类名在仓库里 ≠ CSS 里有**。

此前精简安装的 50 个 item 实测：脚本抽出的 242 个 utility 类名里 241 个能生成 CSS，
剩下 1 个是代码里的对象键（不是类名）—— 也就是 **没有真正的覆盖缺口**。
换 `cn()` 语义也不影响配色：`@/lib/utils` 现在是 registry 原版（clsx + twMerge），
项目自己的代码继续用 `@/shared/lib/cn`（那份有意不做冲突消解，见它的注释）。
这份覆盖率只针对当时的精简集合，新增组件尚未逐个做视觉验收。

排查「某个组件看起来没样式」的顺序：① `bunx tsc --noEmit`；② `bunx vite build`；
③ 用一个临时页挂载它看一眼（原 `/beui` 组件清单页已删）；④ 用 `uno.theme.ts` / `global.css` 核对 token 名。

## 排查与验收

```bash
bunx tsc --noEmit        # 类型
bunx vite build          # 产物（build 脚本本身也跑 tsc）
bun run beui:check -- --all # 全量 vendoring 是否自洽
```

真机验收（无 Playwright 依赖，Chrome + CDP，脚本在 `/tmp` 里跑完即弃）：
挂载了待验收组件的页面上，computed style 要能读到 token 的颜色（`--card` 白、`--border` 浅灰、`--success` 绿）、
`animate-marquee` 的 `animation-name` 必须是 `marquee`；
侧栏「划过去高亮」要能采到 ≥5 个中间位置、落点与目标行 top 相差 ≤2px、移出列表后高亮消失。

`.pi-lens.json` 把 `src/shared/ui/{motion,agents,charts}/**` 与 `src/lib/**` 排除在 pi-lens 扫描之外：
那是 vendored 的第三方代码，不该按本项目的 lint 规则（`SAFETY:` 注释、inline styles 之类）要求它。
