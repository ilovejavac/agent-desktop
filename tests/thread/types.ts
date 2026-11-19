import { desktop, events } from '../../src/shared/lib/ipc.ts';
import { emit } from '../../electron/service.ts';

const result: Promise<number> = desktop.probe.echo(42);
const detach: () => void = events.stream.tick((p) => {
    const at: number = p.at;
    void at;
});
emit.stream.tick({ at: 1, index: 0 });
emit.legacy.item({ jobId: 'x', index: 0, text: 'x' });
// @ts-expect-error legacy emitter payload remains checked against generated Events
emit.legacy.item({ jobId: 'x', index: 'bad', text: 'x' });
void result;
void detach;
// @ts-expect-error incorrect argument
desktop.probe.echo('42');
// @ts-expect-error incorrect inferred return
const incorrect: Promise<string> = desktop.probe.echo(42);
// @ts-expect-error incorrect direct event payload
emit.stream.tick({ at: 'bad', index: 0 });
// @ts-expect-error listener payload contract
events.stream.tick((p: string) => console.log(p));
