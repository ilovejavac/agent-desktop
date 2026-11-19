import { useEffect, useState } from 'react';
import type { JobId, RemoteJob } from '~/electron/thread/contract.ts';
import { recoverJob } from './ipc.ts';
import { observeJobState } from './direct-client.ts';

type FromMethod<F> = F extends (...args: any[]) => Promise<infer J> ? J : never;
export interface JobView<J> {
    job: J | null;
    error: Error | null;
}
/** Only a typed JobId preserves generic types; an ordinary string requires an explicit type assertion. */
export function useJob<R, E, S>(id: JobId<R, E, S> | null | undefined): JobView<RemoteJob<R, E, S>>;
export function useJob<F extends (...args: any[]) => Promise<RemoteJob>>(id: string | null | undefined): JobView<FromMethod<F>>;
export function useJob(id: string | null | undefined): JobView<RemoteJob>;
export function useJob(id: string | null | undefined): JobView<RemoteJob> {
    const [view, setView] = useState<JobView<RemoteJob> & { id: typeof id }>({ id, job: null, error: null });
    useEffect(() => {
        if (!id) {
            setView({ id, job: null, error: null });
            return;
        }
        let mounted = true;
        const subscriptions = new Set<() => void>();
        setView({ id, job: null, error: null });
        void recoverJob(id).then(
            (original) => {
                if (!mounted) return;
                // Track only THIS Hook instance's listeners; another Hook/handle must not be detached.
                const job: RemoteJob = {
                    get id() {
                        return original.id;
                    },
                    get state() {
                        return original.state;
                    },
                    get result() {
                        return original.result;
                    },
                    get connection() {
                        return original.connection;
                    },
                    get recoveryError() {
                        return original.recoveryError;
                    },
                    get cursor() {
                        return original.cursor;
                    },
                    abort: () => original.abort(),
                    recover: () => original.recover(),
                    snapshots: (listener) => {
                        if (!mounted) throw Object.assign(new Error('JOB_VIEW_DISPOSED'), { code: 'JOB_VIEW_DISPOSED' });
                        const off = original.snapshots(listener);
                        subscriptions.add(off);
                        return () => {
                            if (subscriptions.delete(off)) off();
                        };
                    },
                    events: new Proxy(
                        {},
                        {
                            get: (_target, event: string) => (listener: (payload: unknown) => void) => {
                                if (!mounted) throw Object.assign(new Error('JOB_VIEW_DISPOSED'), { code: 'JOB_VIEW_DISPOSED' });
                                const subscribe = (original.events as Record<string, (listener: (payload: unknown) => void) => () => void>)[
                                    event
                                ];
                                const off = subscribe(listener);
                                subscriptions.add(off);
                                return () => {
                                    if (subscriptions.delete(off)) off();
                                };
                            },
                        },
                    ) as RemoteJob['events'],
                };
                subscriptions.add(
                    observeJobState(original, () => {
                        if (mounted) setView({ id, job, error: job.recoveryError ?? null });
                    }),
                );
                setView({ id, job, error: null });
                void job.result.then(
                    () => {
                        if (mounted) setView({ id, job, error: null });
                    },
                    (cause) => {
                        if (mounted) setView({ id, job, error: cause instanceof Error ? cause : new Error(String(cause)) });
                    },
                );
            },
            (cause) => {
                if (mounted) setView({ id, job: null, error: cause instanceof Error ? cause : new Error(String(cause)) });
            },
        );
        return () => {
            mounted = false;
            for (const off of subscriptions) off();
            subscriptions.clear();
        };
    }, [id]);
    // The prop can change one render before effect cleanup/setup. Never expose the previous job.
    return view.id === id ? view : { job: null, error: null };
}
