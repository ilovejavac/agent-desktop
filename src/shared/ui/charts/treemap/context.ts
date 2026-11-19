// beUI registry · registry:components/charts/treemap/context.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import { useReducedMotion } from 'motion/react';
import {
    type ComponentProps,
    createContext,
    useCallback,
    useContext,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState
} from 'react';
import { useHoverCapable } from '@/lib/hooks/use-hover-capable.ts';
import { useRowCursor } from '@/lib/hooks/use-row-cursor.ts';
import { useMessages } from '@/lib/i18n.tsx';
import { type TreemapMessages, treemapMessages } from '@/shared/ui/charts/treemap/messages.ts';
import { buildTreemap, layoutTreemap, TREEMAP_COLORS, type TreemapNode } from '@/shared/ui/charts/treemap/model.ts';

const defaultFormat = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });

export interface TreemapProps extends ComponentProps<'section'> {
    /** Flat leaves or nested groups. Tile area uses leaf values; groups sum their descendants. */
    data: readonly TreemapNode[];
    label?: string;
    formatValue?: (value: number) => string;
    /** Top-level palette; nodes can override their inherited color and textColor. */
    colors?: readonly string[];
    textColor?: string;
    activeId?: string | null;
    defaultActiveId?: string | null;
    onActiveChange?: (id: string | null) => void;
    /** Override any built-in string. */
    labels?: Partial<TreemapMessages>;
}

export function useTreemapModel({
    data,
    label: customLabel,
    formatValue = defaultFormat,
    colors = TREEMAP_COLORS,
    textColor = '#ffffff',
    activeId,
    defaultActiveId = null,
    onActiveChange,
    labels,
}: TreemapProps) {
    const t = useMessages('treemap', treemapMessages, labels);
    const label = customLabel ?? t('label');
    const model = useMemo(() => buildTreemap(data, colors, textColor), [data, colors, textColor]);
    const [size, setSize] = useState({ width: 1000, height: 625 });
    const tiles = useMemo(() => layoutTreemap(model.nodes, size.width, size.height), [model.nodes, size]);
    const cursor = useRowCursor(tiles, '');
    const [internalId, setInternalId] = useState(defaultActiveId);
    if (internalId !== null && !tiles.some((tile) => tile.id === internalId)) setInternalId(null);
    const requestedId = activeId === undefined ? internalId : activeId;
    const active = tiles.find((tile) => tile.id === requestedId) ?? null;
    const [tooltipOpen, setTooltipOpen] = useState(false);
    const plotRef = useRef<HTMLDivElement>(null);
    const buttons = useRef(new Map<string, HTMLButtonElement>());
    const tooltipId = useId();
    const latest = useRef({ activeId, requestedId, onActiveChange });
    useLayoutEffect(() => {
        latest.current = { activeId, requestedId, onActiveChange };
    });
    const setActive = useCallback((id: string | null) => {
        const current = latest.current;
        if (current.activeId === undefined) setInternalId(id);
        if (current.requestedId !== id) current.onActiveChange?.(id);
    }, []);
    const registerButton = useCallback((id: string, node: HTMLButtonElement | null) => {
        if (node) buttons.current.set(id, node);
        else buttons.current.delete(id);
    }, []);
    return {
        ...model,
        tiles,
        size,
        setSize,
        label,
        t,
        formatValue,
        active,
        setActive,
        cursor,
        tooltipOpen,
        setTooltipOpen,
        plotRef,
        buttons,
        registerButton,
        tooltipId,
        reduce: useReducedMotion(),
        canHover: useHoverCapable(),
    };
}

export const TreemapContext = createContext<ReturnType<typeof useTreemapModel> | null>(null);

export function useTreemap() {
    const context = useContext(TreemapContext);
    if (!context) throw new Error('Treemap parts must be rendered inside Treemap.');
    return context;
}
