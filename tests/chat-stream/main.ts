import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';

async function runNewChat() {
    const window = new BrowserWindow({
        show: false,
        webPreferences: {
            sandbox: true,
            contextIsolation: true,
            backgroundThrottling: false,
            preload: path.join(__dirname, 'new-chat-preload.cjs'),
        },
    });
    try {
        await window.loadFile(path.resolve('dist/index.html'));
        const result = await window.webContents.executeJavaScript(
            'window.testNewChat().then(message => ({ message }), error => ({ error: error.message }))',
        );
        if (result.error) throw new Error(result.error);
        return result.message;
    } finally {
        window.destroy();
    }
}

if (process.env.CHAT_STREAM_REDUCED_MOTION) app.commandLine.appendSwitch('force-prefers-reduced-motion');
app.whenReady().then(async () => {
    const window = new BrowserWindow({
        show: false,
        webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false },
    });
    const timer = setTimeout(() => app.exit(1), process.env.CHAT_STREAM_RECORDING ? 180000 : 45000);
    try {
        await window.loadFile(path.join(__dirname, 'index.html'));
        if (process.env.CHAT_STREAM_RECORDING) {
            const { recording, paced = false } = JSON.parse(await readFile(process.env.CHAT_STREAM_RECORDING, 'utf8'));
            const result = await window.webContents.executeJavaScript(`fixture.replayRecording(${JSON.stringify(recording)}, ${JSON.stringify(paced)})`);
            await writeFile(path.join(__dirname, `replay-${process.env.CHAT_STREAM_LABEL ?? 'latest'}.json`), JSON.stringify(result));
            console.log(JSON.stringify({ ...result, samples: result.samples.length }));
            app.exit(result.complete ? 0 : 1);
            return;
        }
        console.log(`PASS ${await runNewChat()}`);
        if (process.env.CHAT_STREAM_REDUCED_MOTION) {
            console.log(`PASS ${await window.webContents.executeJavaScript('fixture.runThinkingDisclosure()')}`);
            console.log(`PASS ${await window.webContents.executeJavaScript('fixture.runImmediate("reduced")')}`);
            app.exit(0);
            return;
        }
        console.log(`PASS ${await window.webContents.executeJavaScript('fixture.runThinkingDisclosure()')}`);
        const results = await window.webContents.executeJavaScript('fixture.run()');
        for (const result of results) console.log(`PASS ${result}`);
        const hidden = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
        await hidden.loadFile(path.join(__dirname, 'index.html'));
        console.log(`PASS ${await hidden.webContents.executeJavaScript('fixture.runImmediate("hidden")')}`);
        hidden.destroy();
        app.exit(0);
    } catch (error) {
        console.error(error);
        app.exit(1);
    } finally {
        clearTimeout(timer);
    }
});
