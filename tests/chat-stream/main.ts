import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';

async function runRenderer<T>(window: BrowserWindow, expression: string): Promise<T> {
    const response = await window.webContents.executeJavaScript(
        `Promise.resolve().then(() => ${expression}).then(result => ({ result }), error => ({ error: error.stack ?? String(error) }))`,
    );
    if (response.error) throw new Error(response.error);
    return response.result;
}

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
            'window.testNewChat().then(message => ({ message }), error => ({ error: error.stack ?? error.message }))',
        );
        if (result.error) throw new Error(result.error);
        console.log(`PASS ${result.message}`);
        const commands = await window.webContents.executeJavaScript(
            'window.testChatCommands().then(message => ({ message }), error => ({ error: error.message }))',
        );
        if (commands.error) throw new Error(commands.error);
        console.log(`PASS ${commands.message}`);

        const debuggerSession = window.webContents.debugger;
        debuggerSession.attach();
        const enter = async (shift = false) => {
            const event = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: shift ? 8 : 0 };
            await debuggerSession.sendCommand('Input.dispatchKeyEvent', { ...event, type: 'keyDown', text: '\r' });
            await debuggerSession.sendCommand('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
        };
        const before: string[] = await window.webContents.executeJavaScript('window.sentPrompts()');
        await debuggerSession.sendCommand('Input.imeSetComposition', { text: 'zhong', selectionStart: 5, selectionEnd: 5 });
        const placeholderVisible = await window.webContents.executeJavaScript(
            'document.querySelector(\'[data-slot="chat-draft-placeholder"]\') !== null',
        );
        if (placeholderVisible) throw new Error('The composer placeholder must hide while IME composition is active');
        await enter();
        await debuggerSession.sendCommand('Input.insertText', { text: '中文' });
        await enter(true);
        await debuggerSession.sendCommand('Input.insertText', { text: '第二行' });
        const afterComposition = await window.webContents.executeJavaScript('window.sentPrompts().length');
        if (afterComposition !== before.length) throw new Error('IME candidate confirmation and Shift+Enter must not send');
        const draftHtml = await window.webContents.executeJavaScript('document.querySelector(\'[data-slot="chat-draft-editor"]\').innerHTML');
        await enter();
        const prompt = await window.webContents.executeJavaScript(`new Promise((resolve) => {
            const deadline = performance.now() + 5000;
            const check = () => {
                const prompts = window.sentPrompts();
                if (prompts.length > ${before.length}) resolve(prompts.at(-1));
                else if (performance.now() < deadline) setTimeout(check, 10);
                else resolve(undefined);
            };
            check();
        })`);
        if (prompt !== '中文\n第二行') throw new Error(`Unexpected prompt after IME and Shift+Enter: ${JSON.stringify(prompt)} (${JSON.stringify(draftHtml)})`);
        const attachments = await window.webContents.executeJavaScript(
            'window.testAttachments().then(message => ({ message }), error => ({ error: error.stack ?? error.message }))',
        );
        if (attachments.error) throw new Error(attachments.error);
        console.log(`PASS ${attachments.message}`);

        const realDirectory = await mkdtemp(path.join(tmpdir(), 'wali-real-attachment-'));
        const realPath = path.join(realDirectory, 'real-file.md');
        await writeFile(realPath, '# real attachment');
        try {
            await window.webContents.executeJavaScript('window.resetForRealFile()');
            const { root } = await debuggerSession.sendCommand('DOM.getDocument');
            const { nodeId } = await debuggerSession.sendCommand('DOM.querySelector', {
                nodeId: root.nodeId,
                selector: 'form input[type="file"]',
            });
            if (!nodeId) throw new Error('The attachment file input was not found');
            await debuggerSession.sendCommand('DOM.setFileInputFiles', { nodeId, files: [realPath] });
            const realFile = await window.webContents.executeJavaScript(
                `window.assertRealFileSubmitted(${JSON.stringify(realPath)}, ${JSON.stringify('real-file.md')}).then(message => ({ message }), error => ({ error: error.stack ?? error.message }))`,
            );
            if (realFile.error) throw new Error(realFile.error);
            console.log(`PASS ${realFile.message}`);
        } finally {
            await rm(realDirectory, { recursive: true, force: true });
        }
        return 'Chinese IME composition, Shift+Enter, and plain Enter passed';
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
    window.webContents.on('console-message', ({ level, message }) => {
        if (level === 'error') console.error(message);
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
            console.log(`PASS ${await runRenderer(window, 'fixture.runThinkingDisclosure()')}`);
            console.log(`PASS ${await runRenderer(window, 'fixture.runImmediate("reduced")')}`);
            app.exit(0);
            return;
        }
        console.log(`PASS ${await runRenderer(window, 'fixture.runThinkingDisclosure()')}`);
        const results = await runRenderer<string[]>(window, 'fixture.run()');
        for (const result of results) console.log(`PASS ${result}`);
        const hidden = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
        await hidden.loadFile(path.join(__dirname, 'index.html'));
        console.log(`PASS ${await runRenderer(hidden, 'fixture.runImmediate("hidden")')}`);
        hidden.destroy();
        app.exit(0);
    } catch (error) {
        console.error(error);
        app.exit(1);
    } finally {
        clearTimeout(timer);
    }
});
