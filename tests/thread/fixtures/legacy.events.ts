export type Events = {
    item: { jobId: string; index: number; text: string };
    done: { jobId: string; total: number };
};
