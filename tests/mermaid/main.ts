import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

app.whenReady().then(async () => {
    const window = new BrowserWindow({ show: false, width: 1000, height: 850, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
    const deadline = setTimeout(() => { console.error('Mermaid fixture timed out'); app.exit(1); }, 60_000);
    try {
        await window.loadFile(path.join(__dirname, 'index.html'));
        const results: string[] = await window.webContents.executeJavaScript('fixture.run()');
        for (const result of results) console.log(`PASS ${result}`);
        await writeFile(path.join(__dirname, 'diagram.png'), (await window.webContents.capturePage()).toPNG());
        console.log(`${results.length} Mermaid browser checks passed`);
        app.exit(0);
    } catch (cause) {
        console.error(cause);
        app.exit(1);
    } finally { clearTimeout(deadline); }
});
