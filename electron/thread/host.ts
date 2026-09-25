import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { once, setMaxListeners } from 'node:events';
import { ipcMain, MessageChannelMain, utilityProcess } from 'electron';
import type { UtilityProcess, WebContents } from 'electron';
import { threadGroups } from '~/service.generated.ts';
import { ModuleProcess } from './process-lifecycle.ts';

interface Client { contents: WebContents; nonces: Map<string, string> }
/** Main only owns processes and transfers ports; no business message handlers. */
export class ThreadHost {
    private modules = new Map<string, ModuleProcess<UtilityProcess>>();
    private clients = new Map<number, Client>();
    private stopping = false;
    private stopped?: Promise<void>;
    private readonly request = (event: Electron.IpcMainEvent, group: unknown, nonce: unknown) => {
        const client = this.clients.get(event.sender.id);
        if (!client || event.senderFrame !== event.sender.mainFrame || typeof group !== 'string' ||
            !this.modules.has(group) || typeof nonce !== 'string' || nonce.length > 128) return;
        client.nonces.set(group, nonce);
        void this.connect(group, client, nonce);
    };
    constructor(private directory: string) {
        this.directory = directory.replace(/\.asar([\\/])/, '.asar.unpacked$1');
        for (const group of threadGroups) this.modules.set(group, new ModuleProcess(
            (ready, exit) => {
                const child = utilityProcess.fork(path.join(this.directory, 'thread-utility.cjs'), [group, randomUUID()], { serviceName: `wali-${group}` });
                child.on('message', message => { if (message?.kind === 'ready') ready(); });
                child.once('exit', exit);
                return child;
            }, () => {
                for (const client of this.clients.values()) {
                    const nonce = client.nonces.get(group);
                    if (nonce && !client.contents.isDestroyed()) client.contents.send('wali:thread-disconnected', { group, nonce });
                }
            }, child => child.kill(),
        ));
    }
    start(): void {
        ipcMain.on('wali:thread-connect', this.request);
        for (const module of this.modules.values()) void module.start().catch(error => console.error('[thread:start]', error));
    }
    attach(contents: WebContents): void {
        const client: Client = { contents, nonces: new Map() };
        this.clients.set(contents.id, client);
        const detach = () => {
            client.nonces.clear();
            // Detach only this renderer. The app-owned tasks keep running in their utility.
            for (const module of this.modules.values()) {
                try { module.current?.postMessage({ kind: 'detach', id: contents.id }); } catch { /* process exited */ }
            }
        };
        contents.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => { if (mainFrame && !inPlace) detach(); });
        contents.once('destroyed', () => { detach(); this.clients.delete(contents.id); });
    }
    private async connect(group: string, client: Client, nonce: string): Promise<void> {
        try {
            const child = await this.modules.get(group)!.start();
            if (this.stopping || client.nonces.get(group) !== nonce || client.contents.isDestroyed()) return;
            const { port1, port2 } = new MessageChannelMain();
            try {
                child.postMessage({ kind: 'connect', id: client.contents.id, nonce }, [port1]);
                client.contents.postMessage('wali:thread-port', { group, nonce }, [port2]);
            } catch (error) { port1.close(); port2.close(); throw error; }
        } catch {
            if (!client.contents.isDestroyed() && client.nonces.get(group) === nonce) {
                client.contents.send('wali:thread-disconnected', { group, nonce });
            }
        }
    }
    shutdown(): Promise<void> {
        if (this.stopped) return this.stopped;
        this.stopping = true;
        ipcMain.off('wali:thread-connect', this.request);
        const signal = AbortSignal.timeout(10_000);
        setMaxListeners(Math.max(10, this.modules.size), signal);
        this.stopped = Promise.all([...this.modules.values()].map(async module => {
            const child = module.stop();
            if (!child) return undefined;
            const stopped = (message: { kind?: string }) => { if (message?.kind === 'stopped') child.kill(); };
            child.on('message', stopped);
            // Native once handles listener cleanup. A stopped ACK is not an OS exit.
            const exited = once(child, 'exit', { signal });
            try { child.postMessage({ kind: 'shutdown' }); } catch { child.kill(); }
            try { await exited; } catch { child.kill(); }
            finally { child.off('message', stopped); }
            return undefined;
        })).then(() => {});
        return this.stopped;
    }
}
