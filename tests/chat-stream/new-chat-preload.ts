import { contextBridge } from 'electron';
import type { AgentEvent, AgentEventData } from '@centlu/agent-core';
import type { ModelChooser } from '../../service/model/model.model.ts';
import type { SessionStore } from '../../service/session/session.model.ts';

function installNewChatFixture() {
    const sessions: SessionStore[] = [];
    const sent: { sessionId: string; prompt: string }[] = [];
    const resumed: string[] = [];
    const interrupted: string[] = [];
    const history: AgentEvent[] = [];
    const longTitle = 'Very long conversation title '.repeat(10).trim();
    let creating: SessionStore | undefined;
    let activity = { revision: 0, sessionIds: [] as string[] };
    let finishRun: (() => void) | undefined;
    const allowModel = Promise.withResolvers<void>();
    const allowCreate = Promise.withResolvers<void>();
    const allowSnapshot = Promise.withResolvers<void>();
    const allowTitle = Promise.withResolvers<void>();
    const allowInterrupt = Promise.withResolvers<void>();

    const bridge: NonNullable<Window['waliIpc']> = {
        platform: 'darwin',
        invoke: async () => undefined,
        on: () => () => {},
        requestThreadPort(group, nonce) {
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = async ({ data }) => {
                if (data.kind !== 'call') return;
                const result = (value: unknown) => port1.postMessage({ kind: 'result', id: data.id, value });
                const publishActivity = (sessionIds: string[]) => {
                    activity = { revision: activity.revision + 1, sessionIds };
                    port1.postMessage({ kind: 'event', channel: 'chatRuntime:activity:events', payload: activity });
                };
                const publishChat = (sessionId: string, event: AgentEventData) => {
                    const payload = { ...event, sessionId, id: crypto.randomUUID(), seq: history.length + 1, timestamp: Date.now() };
                    history.push(payload);
                    port1.postMessage({ kind: 'event', channel: 'chatRuntime:event:events', payload });
                };
                switch (`${group}.${data.method}`) {
                    case 'model.chooser':
                        await allowModel.promise;
                        result({
                            choices: [{ modelId: 'fixture', name: 'Fixture model', thinkingLevel: 'high', contextWindow: 450000 }],
                            selection: { modelId: 'fixture', thinkingLevel: 'high' },
                        } satisfies ModelChooser);
                        break;
                    case 'session.list':
                        result(sessions);
                        break;
                    case 'session.delete': {
                        const index = sessions.findIndex(({ id }) => id === data.args[0]);
                        if (index >= 0) sessions.splice(index, 1);
                        result(index >= 0);
                        break;
                    }
                    case 'session.create': {
                        const session = { ...data.args[0], storage: 'fixture.jsonl', project: '' };
                        creating = session;
                        await allowCreate.promise;
                        sessions.push(session, { id: 'idle', title: 'Idle chat', storage: 'idle.jsonl', project: '' });
                        result(session);
                        break;
                    }
                    case 'session.generateTitle': {
                        await allowTitle.promise;
                        const session = sessions.find(({ id }) => id === data.args[0])!;
                        session.title = longTitle;
                        result(true);
                        break;
                    }
                    case 'chatRuntime.snapshot': {
                        await allowSnapshot.promise;
                        const saved = history.filter(({ sessionId }) => sessionId === data.args[0]);
                        result({ history: saved, contextWindow: 450000, hasResumeContext: saved.some((event) => event.type === 'message.ended' && event.payload.role === 'user') });
                        break;
                    }
                    case 'chatRuntime.history':
                        result(history.filter(({ sessionId }) => sessionId === data.args[0]));
                        break;
                    case 'chatRuntime.activity':
                        result(activity);
                        break;
                    case 'chatRuntime.send': {
                        const [sessionId, prompt] = data.args;
                        const runId = crypto.randomUUID();
                        sent.push({ sessionId, prompt });
                        result(undefined);
                        publishActivity([sessionId]);
                        publishChat(sessionId, { runId, type: 'run.started', payload: null });
                        publishChat(sessionId, { runId, type: 'message.ended', payload: {
                            role: 'user', messageId: 'first-message', content: [{ kind: 'text', partIndex: 0, text: prompt }],
                        } });
                        finishRun = () => {
                            publishChat(sessionId, { runId, type: 'turn.ended', payload: { turnId: 'last-turn', status: 'cancelled' } });
                            publishChat(sessionId, { runId, type: 'run.ended', payload: { status: 'cancelled' } });
                            publishActivity([]);
                        };
                        break;
                    }
                    case 'chatRuntime.resume': {
                        const [sessionId] = data.args;
                        const runId = crypto.randomUUID();
                        resumed.push(sessionId);
                        result(undefined);
                        publishActivity([sessionId]);
                        publishChat(sessionId, { runId, type: 'run.started', payload: null });
                        if (resumed.length > 1) {
                            publishChat(sessionId, { runId, type: 'run.ended', payload: { status: 'succeeded' } });
                            publishActivity([]);
                        }
                        break;
                    }
                    case 'chatRuntime.abort': {
                        const [sessionId] = data.args;
                        const activeRun = history.findLast((event) => event.sessionId === sessionId && event.type === 'run.started');
                        if (activeRun?.type !== 'run.started') throw new Error('No active run to interrupt');
                        interrupted.push(sessionId);
                        result(undefined);
                        await allowInterrupt.promise;
                        publishChat(sessionId, { runId: activeRun.runId, type: 'run.ended', payload: { status: 'cancelled' } });
                        publishActivity([]);
                        break;
                    }
                }
            };
            window.postMessage({ type: 'wali:thread-port', group, nonce }, '*', [port2]);
        },
    };
    Object.assign(window, { waliIpc: bridge });

    async function waitFor(check: () => unknown, message: string) {
        const deadline = performance.now() + 5000;
        while (!check()) {
            if (performance.now() >= deadline) throw new Error(message);
            await new Promise((resolve) => setTimeout(resolve, 10));
        }
    }

    const composer = () => document.querySelector<HTMLTextAreaElement>('textarea');
    const composerFocused = () => composer() !== null && document.activeElement === composer();
    const thread = () => document.querySelector('[data-slot="message-scroller"]');
    function pressNewChat(modifier: 'ctrlKey' | 'metaKey') {
        const event = new KeyboardEvent('keydown', { key: 'n', [modifier]: true, bubbles: true, cancelable: true });
        (document.activeElement ?? document.body).dispatchEvent(event);
        if (!event.defaultPrevented) throw new Error(`New chat must handle ${modifier}+N`);
    }

    Object.assign(window, {
        async testNewChat() {
            await waitFor(composer, 'The home composer did not render');
            if (thread() || composer()!.value) throw new Error('Home must open with an empty composer and no conversation');
            if (sessions.length || sent.length) throw new Error('Opening the home page must not start a session');

            document.querySelector<HTMLElement>('aside a[href="#/project"]')!.click();
            await waitFor(() => location.hash === '#/project' && !composer(), 'The project page did not render');
            pressNewChat('ctrlKey');
            await waitFor(() => location.hash === '#/' && composer() && !composer()!.value, 'Ctrl+N must open the new chat composer');
            if (!composer()!.disabled) throw new Error('The composer must wait for the available models');
            allowModel.resolve();
            await waitFor(composerFocused, 'Ctrl+N must focus the composer as soon as it becomes available');
            if (creating || sent.length) throw new Error('The shortcut must not create a session before the first message');

            const prompt = 'First message';
            const input = composer()!;
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, prompt);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.blur();
            pressNewChat('ctrlKey');
            await waitFor(composerFocused, 'Ctrl+N must refocus the composer from the new chat page');
            if (composer()?.value !== prompt) throw new Error('Refocusing the composer must preserve the draft');
            input.form!.requestSubmit();
            input.form!.requestSubmit();
            await waitFor(() => creating, 'Submitting must immediately create one session');
            const sessionPath = `#/${creating!.id}`;
            await waitFor(() => location.hash === sessionPath && thread(), 'Session must open before persistence responds');
            await waitFor(
                () => [...document.querySelectorAll('aside a[aria-current="page"]')].some((link) => link.getAttribute('href') === sessionPath),
                'The new sidebar link must be selected before persistence responds',
            );
            if (sessions.length || sent.length) throw new Error('The first message must wait for persistence');

            allowCreate.resolve();
            allowSnapshot.resolve();
            await waitFor(() => thread()?.textContent?.includes(prompt), 'The first message did not render in the session');
            if (sent.length !== 1 || sent[0].sessionId !== sessions[0].id || sent[0].prompt !== prompt) {
                throw new Error('The first prompt must be sent once to the newly created session');
            }

            const link = () => document.querySelector(`aside a[href="${sessionPath}"]`);
            const spinner = () => link()?.querySelector('[role="status"]');
            const title = () => link()?.querySelector<HTMLElement>('[title]');
            await waitFor(spinner, 'The running session must show a sidebar spinner');
            const header = () => document.querySelector('h1');
            const getVariant = (element: Element | null | undefined) =>
                element?.querySelector('[data-title-transition]')?.getAttribute('data-title-transition');
            if (title()?.title !== prompt || !header()?.textContent?.includes(prompt) || getVariant(link()) || getVariant(header())) {
                throw new Error('The initial title must appear without playing a transition');
            }
            allowTitle.resolve();
            await waitFor(() => title()?.title === longTitle, 'The full session title must be available on hover');
            if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
                await waitFor(() => [getVariant(link()), getVariant(header())].every((variant) =>
                    variant && ['cascade', 'swap', 'scramble'].includes(variant)), 'Both titles must use a reasoning text transition');
            } else if (!header()?.textContent?.includes(longTitle) || getVariant(link()) || getVariant(header())) {
                throw new Error('Reduced motion must show the AI title without a transition');
            }
            await waitFor(() => {
                const visual = title()?.querySelector<HTMLElement>('.truncate');
                return (visual?.querySelector('[aria-hidden="true"]')?.textContent ?? visual?.textContent) === longTitle;
            }, 'The transition must settle on the exact AI title');
            const visualTitle = title()!.querySelector<HTMLElement>('.truncate') ?? title()!;
            if (getComputedStyle(visualTitle).textOverflow !== 'ellipsis' || visualTitle.scrollWidth <= visualTitle.clientWidth) {
                throw new Error('The long session title must be truncated');
            }
            const spinnerBounds = spinner()!.getBoundingClientRect();
            if (spinnerBounds.width < 12 || spinnerBounds.left < title()!.getBoundingClientRect().right ||
                spinnerBounds.right > link()!.getBoundingClientRect().right) {
                throw new Error('The long title must leave room for the spinner on the right');
            }
            if (document.querySelector('aside a[href="#/idle"] [role="status"]')) throw new Error('Idle sessions must not show a spinner');
            pressNewChat('metaKey');
            await waitFor(() => location.hash === '#/' && composer() && !composer()!.value && !thread(), 'Cmd+N must open a blank new chat');
            await waitFor(composerFocused, 'Cmd+N must focus the composer after leaving a conversation');
            if (sent.length !== 1 || sessions.length !== 2) throw new Error('Cmd+N must not start another session or send a message');
            if (!spinner()) throw new Error('The sidebar spinner must survive leaving the running conversation');
            finishRun!();
            await waitFor(() => !spinner(), 'The sidebar spinner must disappear when the background request settles');

            (link() as HTMLElement).click();
            const resumeButton = () => composer()?.form?.querySelector<HTMLButtonElement>('button:has(.lucide-play)');
            await waitFor(() => resumeButton() && !resumeButton()!.disabled, 'The saved cancelled run must show an enabled resume button');
            const navigationItems = () => thread()?.querySelectorAll('[data-slot="preview-rail-item"]').length;
            await waitFor(() => navigationItems() === 1, 'The saved question must have a navigation item');
            resumeButton()!.click();
            await waitFor(() => resumed.length === 1, 'Clicking the resume button must invoke the runtime');
            if (resumed[0] !== creating!.id || sent.length !== 1) throw new Error('Resume must target the existing conversation without submitting a prompt');
            const stopButton = () => composer()?.form?.querySelector<HTMLButtonElement>('button:has(.lucide-square)');
            await waitFor(stopButton, 'The running conversation must show a stop button');
            const stopLabel = stopButton()!.getAttribute('aria-label');
            stopButton()!.click();
            await waitFor(() => interrupted.length === 1, 'Clicking stop must invoke chatRuntime.abort');
            if (interrupted[0] !== creating!.id) throw new Error('Stop must interrupt the active session');
            if (stopButton()?.getAttribute('aria-label') !== stopLabel) throw new Error('The UI must wait for the agent event before displaying the end of a run');
            allowInterrupt.resolve();
            await waitFor(() => resumeButton() && !resumeButton()!.disabled && resumeButton()!.getAttribute('aria-label') !== stopLabel, 'The cancellation event must restore the resume button');
            await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
            if (navigationItems() !== 1) throw new Error('Stopping a resume without user input must not add a navigation item');
            resumeButton()!.click();
            await waitFor(() => composer()?.form?.querySelector('button[type="submit"] .lucide-arrow-up'), 'A successful resume must restore the send button');

            const idleLink = () => document.querySelector<HTMLElement>('aside a[href="#/idle"]');
            const menuItem = () => document.querySelector<HTMLElement>('[role="menuitem"]');
            const dialog = () => document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]:not([inert])');
            async function deleteFromMenu(link: Element) {
                const row = link.closest('li')!;
                const trigger = row.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
                if (!trigger || link.contains(trigger)) throw new Error('A separate action button must appear next to the chat link');
                if (trigger.getBoundingClientRect().left < link.querySelector('[title]')!.getBoundingClientRect().right) {
                    throw new Error('The action button must sit to the right of the conversation title without overlapping it');
                }
                if (getComputedStyle(trigger).opacity !== '0') throw new Error('The action button must be hidden by default');
                trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
                await waitFor(menuItem, 'The chat action menu did not open');
                const menu = menuItem()!.closest<HTMLElement>('[role="menu"]')!;
                await waitFor(() => getComputedStyle(menu).visibility === 'visible', 'The menu must be positioned next to its trigger');
                if (getComputedStyle(menu).transform !== 'none') throw new Error('The menu must fade into place without scaling or sliding');
                if (menu.offsetWidth >= 176) throw new Error('The single-action menu must stay compact');
                await waitFor(() => getComputedStyle(trigger).opacity === '1', 'The action button must stay visible while its menu is open');
                const nextRow = row.nextElementSibling;
                const start = row.getBoundingClientRect();
                const nextTop = nextRow?.getBoundingClientRect().top;
                menuItem()!.click();
                if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
                    await waitFor(() => !row.isConnected || Number(getComputedStyle(row).opacity) < 1, 'Deleting must start a row fade-out');
                    if (!row.isConnected || !row.inert) throw new Error('The deleted row must stay visible and noninteractive while fading out');
                    const exit = row.getBoundingClientRect();
                    if (Math.abs(exit.left - start.left) > 0.5) throw new Error('The deleted row must fade in place without sliding sideways');
                    if (nextRow && nextTop !== undefined) {
                        await waitFor(() => !row.isConnected || nextRow.getBoundingClientRect().top < nextTop - 2, 'The next row must move up');
                        if (!row.isConnected || row.getBoundingClientRect().height >= start.height) {
                            throw new Error('The sidebar must close the gap while the deleted row is still animating');
                        }
                    }
                }
                await waitFor(() => !link.isConnected || dialog(), 'Selecting delete must remove the conversation');
                if (dialog()) throw new Error('Selecting delete must not open a confirmation dialog');
            }
            idleLink()!.click();
            await waitFor(() => location.hash === '#/idle', 'The idle session did not open');
            await deleteFromMenu(link()!);
            if (String(location.hash) !== '#/idle') throw new Error('Deleting another conversation must not change the current route');
            await deleteFromMenu(idleLink()!);
            await waitFor(() => !idleLink() && location.hash === '#/' && !thread(), 'Deleting the current conversation must return home');
            if (Number(sessions.length) !== 0) throw new Error('Deleted conversations must be removed from persistence');
            location.hash = '#/idle';
            await waitFor(() => location.hash === '#/' && !thread(), 'A deleted conversation must not reopen from its old URL');

            return 'New chat shortcuts, session title and activity, event-driven stop and resume, and sidebar deletion passed';
        },
    });
}

contextBridge.executeInMainWorld({ func: installNewChatFixture });
