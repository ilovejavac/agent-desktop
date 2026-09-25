import path from 'node:path';
import { ipcMain, MessageChannelMain, utilityProcess } from 'electron';
import type { UtilityProcess, WebContents } from 'electron';

/** Lifecycle/control plane only. Never receives business requests or individual events. */
export class ThreadHost {
    private child?: UtilityProcess;
    private ready = false;
    private stopping = false;
    private stopped?: Promise<void>;
    private restart?: ReturnType<typeof setTimeout>;
    private clients = new Map<number, { contents: WebContents; nonce?: string }>();
    private readonly request = (event: Electron.IpcMainEvent, nonce: unknown) => {
        const client = this.clients.get(event.sender.id);
        if (!client || event.senderFrame !== event.sender.mainFrame || typeof nonce !== 'string' || nonce.length > 128) return;
        client.nonce = nonce;
        this.connect(client);
    };
    constructor(private directory: string) {
        this.directory = directory.replace(/\.asar([\\/])/, '.asar.unpacked$1');
    }

    start(): void {
        ipcMain.on('wali:thread-connect', this.request);
        this.spawn();
    }
    private spawn(): void {
        if (this.stopping) return;
        try {
            const child = utilityProcess.fork(path.join(this.directory, 'thread-utility.cjs'), [], { serviceName: 'wali-thread' });
            this.child = child;
            child.on('message', message => {
                if (child !== this.child || message?.kind !== 'ready' || this.stopping) return;
                this.ready = true;
                console.log('[thread] ready', JSON.stringify(message));
                for (const client of this.clients.values()) this.connect(client);
            });
            child.once('exit', () => {
                if (child !== this.child) return;
                this.child = undefined;
                this.ready = false;
                for (const { contents, nonce } of this.clients.values()) if (!contents.isDestroyed() && nonce) {
                    contents.send('wali:thread-disconnected', nonce);
                }
                if (!this.stopping) this.restart = setTimeout(() => this.spawn(), 250);
            });
        } catch (error) {
            console.error('[thread] failed to start', error);
            if (!this.stopping) this.restart = setTimeout(() => this.spawn(), 1000);
        }
    }
    attach(contents: WebContents): void {
        const client = { contents, nonce: undefined as string | undefined };
        this.clients.set(contents.id, client);
        contents.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
            if (!mainFrame || inPlace) return;
            client.nonce = undefined;
            this.child?.postMessage({ kind: 'detach', id: contents.id });
        });
        contents.once('destroyed', () => {
            this.clients.delete(contents.id);
            this.child?.postMessage({ kind: 'detach', id: contents.id });
        });
    }
    private connect(client: { contents: WebContents; nonce?: string }): void {
        if (!this.ready || !this.child || this.stopping || !client.nonce || client.contents.isDestroyed()) return;
        const { port1, port2 } = new MessageChannelMain();
        try {
            this.child.postMessage({ kind: 'connect', id: client.contents.id }, [port1]);
            client.contents.postMessage('wali:thread-port', client.nonce, [port2]);
        } catch (error) {
            port1.close(); port2.close();
            console.error('[thread] port handoff failed', error);
            client.contents.send('wali:thread-disconnected', client.nonce);
        }
    }
    shutdown(): Promise<void> {
        if (this.stopped) return this.stopped;
        this.stopping = true;
        this.ready = false;
        clearTimeout(this.restart);
        ipcMain.off('wali:thread-connect', this.request);
        const child = this.child;
        this.stopped = new Promise(resolve => {
            if (!child) { resolve(); return; }
            const finish = () => { clearTimeout(timer); child.kill(); resolve(); };
            const timer = setTimeout(finish, 10_000);
            child.once('exit', () => { clearTimeout(timer); resolve(); });
            child.on('message', message => { if (message?.kind === 'stopped') finish(); });
            try { child.postMessage({ kind: 'shutdown' }); } catch { finish(); }
        });
        return this.stopped;
    }
}
