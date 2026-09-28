import { task } from '../../../electron/thread/contract.ts';
import { emit } from '../../../electron/thread/events.ts';

export default {
    run: task(async () => {
        for (let index = 0; index < 150; index++) {
            const payload = { index, text: `original-${index}` };
            const accepted = emit.automation.item(payload);
            payload.text = 'mutated-after-emit';
            await accepted;
        }
        return 150;
    }),
};
