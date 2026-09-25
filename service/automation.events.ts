/** Task emissions are private to job.events; ordinary method emissions broadcast through events.automation. */
export type Events = {
    item: { index: number; text: string };
    done: { total: number; elapsedMs: number };
};
