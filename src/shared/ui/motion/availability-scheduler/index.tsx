// beUI registry · registry:components/motion/availability-scheduler/index.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import { LayoutGroup, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocale, useMessages } from '@/lib/i18n.tsx';
import { cn } from '@/lib/utils.ts';
import { DayRow } from '@/shared/ui/motion/availability-scheduler/day-row.tsx';
import {
    type AvailabilitySchedulerMessages,
    availabilitySchedulerMessages
} from '@/shared/ui/motion/availability-scheduler/messages.ts';
import {
    buildOptions,
    type DayAvailability,
    type DayKey,
    defaultWeek,
    panelKey,
    type WeekAvailability,
    weekdayLabel,
    WEEKDAYS
} from '@/shared/ui/motion/availability-scheduler/types.ts';

export { type AvailabilitySchedulerMessages, availabilitySchedulerMessages } from '@/shared/ui/motion/availability-scheduler/messages.ts';
export type { DayAvailability, DayKey, TimeRange, WeekAvailability } from '@/shared/ui/motion/availability-scheduler/types.ts';
export { defaultWeek } from '@/shared/ui/motion/availability-scheduler/types.ts';

export interface AvailabilitySchedulerProps {
    value?: WeekAvailability;
    defaultValue?: WeekAvailability;
    onChange?: (value: WeekAvailability) => void;
    /** Minutes between selectable times. Default 30. */
    step?: number;
    className?: string;
    /** Override any built-in string. */
    labels?: Partial<AvailabilitySchedulerMessages>;
}

export function AvailabilityScheduler({ value, defaultValue, onChange, step = 30, className, labels }: AvailabilitySchedulerProps) {
    const reduce = useReducedMotion() ?? false;
    const groupId = useId();
    const { locale } = useLocale();
    const t = useMessages('availabilityScheduler', availabilitySchedulerMessages, labels);
    const options = useMemo(() => buildOptions(step, locale), [step, locale]);
    const idRef = useRef(0);

    const [internal, setInternal] = useState<WeekAvailability>(() => defaultValue ?? defaultWeek());
    // The row that last opened a dropdown paints above the rest — see DayRow.
    const [openDay, setOpenDay] = useState<DayKey | null>(null);
    // Exactly one time panel is open at a time, and the scheduler is the one that
    // knows which. A panel is absolutely positioned inside its own field, so two
    // open at once paint over each other's options — and nothing else can close
    // the first: a Select only dismisses on an outside *pointerdown*, which
    // keyboard and assistive-technology activation never fires.
    const [openPanel, setOpenPanel] = useState<string | null>(null);
    const controlled = value !== undefined;
    const week = controlled ? value : internal;

    // Which panels the week currently puts on screen. A field that leaves — its
    // day switched off, its range removed — never reports its panel closed: the
    // only thing that dismisses a controlled Select is an outside pointerdown,
    // and a field on its way out is no longer there to hear one. Keeping its id
    // would reopen the panel the moment the same range came back.
    const livePanels = useMemo(() => {
        const ids = new Set<string>();
        for (const { key } of WEEKDAYS) {
            if (!week[key].enabled) continue;
            for (const range of week[key].ranges) {
                ids.add(panelKey(key, range.id, 'start'));
                ids.add(panelKey(key, range.id, 'end'));
            }
        }
        return ids;
    }, [week]);

    useEffect(() => {
        if (openPanel !== null && !livePanels.has(openPanel)) setOpenPanel(null);
    }, [livePanels, openPanel]);

    const commit = useCallback(
        (next: WeekAvailability) => {
            if (!controlled) setInternal(next);
            onChange?.(next);
        },
        [controlled, onChange],
    );

    const setDay = useCallback(
        (day: DayKey, next: DayAvailability) => {
            commit({ ...week, [day]: next });
        },
        [commit, week],
    );

    const panelOpenChange = useCallback((day: DayKey, id: string, open: boolean) => {
        setOpenPanel((current) => (open ? id : current === id ? null : current));
        // Elevation stays on the row that opened last so the panel's collapse
        // animation finishes above its neighbours.
        if (open) setOpenDay(day);
    }, []);

    const copyDay = useCallback(
        (from: DayKey, targets: DayKey[]) => {
            const source = week[from];
            const next = { ...week };
            for (const t of targets) {
                next[t] = {
                    enabled: source.enabled,
                    ranges: source.ranges.map((r) => ({
                        ...r,
                        id: `${t}-c${idRef.current++}`,
                    })),
                };
            }
            commit(next);
        },
        [commit, week],
    );

    return (
        <LayoutGroup id={groupId}>
            <div className={cn('w-full max-w-xl divide-y divide-border', className)}>
                {WEEKDAYS.map(({ key }, index) => (
                    <DayRow
                        key={key}
                        day={key}
                        label={weekdayLabel(index, locale)}
                        t={t}
                        state={week[key]}
                        options={options}
                        reduce={reduce}
                        elevated={openDay === key}
                        openPanel={openPanel}
                        onChange={(next) => setDay(key, next)}
                        onCopy={(targets) => copyDay(key, targets)}
                        onPanelOpenChange={(id, open) => panelOpenChange(key, id, open)}
                    />
                ))}
            </div>
        </LayoutGroup>
    );
}
