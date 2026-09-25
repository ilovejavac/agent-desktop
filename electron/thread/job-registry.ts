export type JobOperation = 'register' | 'cancel' | 'isCancelled' | 'finish';
const fail = (code: string) => Object.assign(new Error(code), { code });

/** One registry per module, owned by utility. Business lifecycle only: never owns a pool slot. */
export class JobRegistry<Owner> {
    private sequence = 0;
    private jobs = new Map<string, { owner: Owner; token: number; cancelled: boolean }>();

    execute(owner: Owner, operation: JobOperation, id: string, token?: number): number | boolean | undefined {
        if (typeof id !== 'string' || !id.length || id.length > 256) throw fail('INVALID_JOB_ID');
        const job = this.jobs.get(id);
        switch (operation) {
            case 'register': {
                if (job) throw fail('JOB_EXISTS');
                const generation = ++this.sequence;
                this.jobs.set(id, { owner, token: generation, cancelled: false });
                return generation;
            }
            case 'cancel':
                if (!job) return false;
                job.cancelled = true;
                return true;
            case 'isCancelled':
                return !job || job.token !== token || job.cancelled;
            case 'finish':
                if (!job || job.token !== token) return;
                if (job.owner !== owner) throw fail('JOB_NOT_OWNED');
                this.jobs.delete(id);
                return;
            default:
                throw fail('INVALID_JOB_OPERATION');
        }
    }

    removeOwner(owner: Owner): void {
        for (const [id, job] of this.jobs) if (job.owner === owner) this.jobs.delete(id);
    }
}
