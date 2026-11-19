// beUI registry · registry:components/motion/availability-scheduler/messages.ts · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
import type { useMessages } from '@/lib/i18n.tsx';

/**
 * English defaults. Override per instance with `labels`, or app-wide with
 * `LocaleProvider`. `{day}` is the weekday name.
 */
export const availabilitySchedulerMessages = {
    toggleDay: 'Toggle {day} availability',
    unavailable: 'Unavailable',
    addTime: 'Add time',
    addRange: 'Add time range to {day}',
    remove: 'Remove',
    removeRange: 'Remove time range',
    copyTimes: 'Copy times',
    copyDay: 'Copy {day} hours to other days',
    copyTo: 'Copy times to',
    everyDay: 'Every day',
    apply: 'Apply',
};

export type AvailabilitySchedulerMessages = typeof availabilitySchedulerMessages;

/** The resolved translator the root hands to its parts. */
export type AvailabilitySchedulerTranslate = ReturnType<typeof useMessages<AvailabilitySchedulerMessages>>;
