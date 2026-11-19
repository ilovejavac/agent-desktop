/** Task emissions are private to job.events; ordinary method emissions broadcast through events.automation. */
export interface StreamItem {
    index: number;
    text: string;
}
export interface AutomationSnapshot {
    items: readonly StreamItem[];
    elapsedMs: number | null;
}
/** Small deterministic demo result; does not retain the final item history. */
export interface AutomationResult {
    text: string;
    total: number;
    elapsedMs: number;
}
export type Events = {
    item: StreamItem;
    done: { total: number; elapsedMs: number };
};
