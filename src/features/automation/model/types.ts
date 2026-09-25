/** One private `job.events.item` payload, kept in arrival order. */
export interface StreamItem {
    index: number;
    text: string;
}

export type AutomationStatus = 'idle' | 'running' | 'done' | 'cancelled' | 'failed';

/**
 * Renderer-side view of the app-owned automation task.
 *
 * The page renders this; it is deliberately *not* page state, so leaving the page
 * cannot drop the stream. Only `jobId` survives a reload (sessionStorage) — the
 * framework does not replay events, so the accumulated items are renderer memory.
 */
export interface AutomationView {
    status: AutomationStatus;
    items: StreamItem[];
    dispatchMs: number | null;
    elapsedMs: number | null;
    error: string | null;
}
