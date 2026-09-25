import { test, expect } from 'bun:test';
import { DirectClient } from '../../src/shared/lib/direct-client.ts';

test('duplicate loss notifications do not reject new readiness waiters', async () => {
    const c = new DirectClient(100);
    const old = new MessageChannel();
    c.connect(old.port1);
    c.disconnect();
    const fresh = c.call('x', 'echo', [7]);
    c.disconnect(); // main exit signal follows the browser port-close signal
    const replacement = new MessageChannel();
    replacement.port2.onmessage = ({data}) => replacement.port2.postMessage({kind:'result', id:data.id, value:data.args[0]});
    c.connect(replacement.port1);
    expect(await fresh).toBe(7);
    c.disconnect(); old.port2.close(); replacement.port2.close();
});

test('port results pair by id, listeners detach, replacement rejects old calls', async () => {
    const c = new DirectClient(30);
    const pair = new MessageChannel();
    pair.port2.onmessage = ({ data }) => {
        if (data.kind === 'call' && data.method !== 'hang') pair.port2.postMessage({ kind: 'result', id: data.id, value: data.args[0] });
    };
    c.connect(pair.port1);
    expect(await c.call('x', 'echo', [42])).toBe(42);
    let count = 0;
    const off = c.subscribe('x:tick:events', () => count++);
    pair.port2.postMessage({ kind: 'event', channel: 'x:tick:events', payload: 1 });
    await new Promise(r => setTimeout(r, 10));
    off();
    pair.port2.postMessage({ kind: 'event', channel: 'x:tick:events', payload: 2 });
    await new Promise(r => setTimeout(r, 10));
    expect(count).toBe(1);
    const pending = c.call('x', 'hang', []).catch(e => e.code);
    await new Promise(r => setTimeout(r, 1));
    c.disconnect();
    expect(await pending).toBe('DISCONNECTED');
    await expect(c.call('x', 'echo', [])).rejects.toMatchObject({ code: 'PORT_NOT_READY' });
    pair.port2.close();
});
