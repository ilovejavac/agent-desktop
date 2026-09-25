import { useSyncExternalStore } from 'react';
import { desktop, recoverJob } from '@/shared/lib/ipc.ts';
import type { AutomationStatus, AutomationView } from './types.ts';

/** Job ids survive a renderer reload; the accumulated stream is renderer memory only. */
const STORAGE_KEY = 'automationJobId';

/** Result and private events of `desktop.automation.produce`, declared by the caller of the recovery. */
type AutomationJob = Awaited<ReturnType<typeof desktop.automation.produce>>;

const empty: AutomationView = { status: 'idle', items: [], dispatchMs: null, elapsedMs: null, error: null };

let view: AutomationView = empty;
let active: AutomationJob | null = null;
let detach: (() => void)[] = [];
let remembered: string | null = null;
let restoring = false;
const listeners = new Set<() => void>();

const message = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause);
const codeOf = (cause: unknown): string | undefined => (cause as { code?: string } | null)?.code;

function publish(patch: Partial<AutomationView>): void {
    view = { ...view, ...patch };
    for (const listener of [...listeners]) listener();
}

function statusOf(job: AutomationJob): AutomationStatus {
    if (job.state === 'succeeded') return 'done';
    if (job.state === 'cancelled') return 'cancelled';
    if (job.state === 'failed') return 'failed';
    return 'running';
}

function finish(job: AutomationJob, patch: Partial<AutomationView>): void {
    if (active !== job) return;
    sessionStorage.removeItem(STORAGE_KEY);
    publish(patch);
}

/**
 * One app-owned subscription per task, owned by this module instead of a component.
 *
 * The task already belongs to the app; keeping the stream here means navigating away
 * and back cannot drop events that arrived in between. Unmounting a page never
 * cancels or detaches it.
 */
function attach(job: AutomationJob): void {
    active = job;
    for (const off of detach) off();
    detach = [
        job.events.item(payload => publish({ items: [...view.items, payload] })),
        job.events.done(payload => publish({ elapsedMs: payload.elapsedMs })),
    ];
    publish({ status: statusOf(job) });
    void job.result.then(
        () => finish(job, { status: 'done' }),
        cause => {
            const code = codeOf(cause);
            finish(job, code === 'ABORT_ERR' ? { status: 'cancelled' } : { status: 'failed', error: message(cause) });
        },
    );
}

/** Reconnect by the persisted id after a reload: the framework re-subscribes, but never replays. */
function restore(): void {
    if (active || restoring || view.status !== 'idle') return;
    const id = sessionStorage.getItem(STORAGE_KEY);
    if (!id || id === remembered) return;
    remembered = id;
    restoring = true;
    void (async () => {
        try {
            // A plain string carries no type proof; the caller declares the shape it recovers.
            const job = (await recoverJob(id)) as AutomationJob;
            if (!active) attach(job);
        } catch (cause) {
            if (!active) publish({ status: 'failed', error: message(cause) });
        } finally {
            restoring = false;
        }
    })();
}

export const automationSession = {
    getSnapshot(): AutomationView {
        return view;
    },
    subscribe(listener: () => void): () => void {
        listeners.add(listener);
        restore();
        return () => {
            listeners.delete(listener);
        };
    },
    /** Never rejects: failures land in the view, so a click handler cannot leak a rejection. */
    async start(text: string, count: number): Promise<void> {
        for (const off of detach) off();
        detach = [];
        active = null;
        sessionStorage.removeItem(STORAGE_KEY);
        publish({ status: 'running', items: [], dispatchMs: null, elapsedMs: null, error: null });
        try {
            const began = performance.now();
            const job = await desktop.automation.produce(text, Math.max(1, Math.floor(count)));
            // Persist even if the page left while the submission was in flight.
            sessionStorage.setItem(STORAGE_KEY, job.id);
            remembered = job.id;
            publish({ dispatchMs: Math.round(performance.now() - began) });
            attach(job);
        } catch (cause) {
            publish({ status: 'failed', error: message(cause) });
        }
    },
    async stop(): Promise<void> {
        try {
            await active?.abort();
        } catch (cause) {
            publish({ error: message(cause) });
        }
    },
};

/** The page renders whatever the session currently holds, including after a remount. */
export function useAutomationSession(): AutomationView {
    return useSyncExternalStore(automationSession.subscribe, automationSession.getSnapshot);
}
