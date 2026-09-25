import { desktop, events } from '../../src/shared/lib/ipc.ts';
import { emit as direct } from '../../electron/thread/events.ts';
import { emit as main } from '../../electron/ipc/events.ts';

const result: Promise<number> = desktop.probe.echo(42);
const detach: () => void = events.stream.tick(p => { const at: number = p.at; void at; });
direct.stream.tick({ at: 1, index: 0 });
main.legacy.item({ jobId: 'x', index: 0, text: 'x' });
// @ts-expect-error legacy emitter payload remains checked against generated Events
main.legacy.item({ jobId: 'x', index: 'bad', text: 'x' });
void result; void detach;
// @ts-expect-error incorrect argument
desktop.probe.echo('42');
// @ts-expect-error incorrect inferred return
const incorrect: Promise<string> = desktop.probe.echo(42);
// @ts-expect-error incorrect direct event payload
direct.stream.tick({ at: 'bad', index: 0 });
// @ts-expect-error direct events cannot go via main
main.stream.tick({ at: 1, index: 0 });
// @ts-expect-error legacy events cannot go via worker
direct.legacy.item({ jobId: 'x', index: 0, text: 'x' });
// @ts-expect-error listener payload contract
events.stream.tick((p: string) => console.log(p));
