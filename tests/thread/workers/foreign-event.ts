import { emit } from '~/electron/thread/events.ts';

export default { run: () => emit.stream.tick({ at: 0, index: 0 }) };
