import { contextBridge } from 'electron';
import type { SessionStore } from '../../service/session/session.model.ts';

function installNewChatFixture() {
    const sessions: SessionStore[] = [];
    const sent: { sessionId: string; prompt: string }[] = [];
    const longTitle = 'Very long conversation title '.repeat(10).trim();
    let creating: SessionStore | undefined;
    let activity = { revision: 0, sessionIds: [] as string[] };
    let finishRun: (() => void) | undefined;
    const allowCreate = Promise.withResolvers<void>();
    const allowSnapshot = Promise.withResolvers<void>();
    const allowTitle = Promise.withResolvers<void>();

    const bridge: NonNullable<Window['waliIpc']> = {
        platform: 'darwin',
        invoke: async () => undefined,
        on: () => () => {},
        requestThreadPort(group, nonce) {
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = async ({ data }) => {
                if (data.kind !== 'call') return;
                const result = (value: unknown) => port1.postMessage({ kind: 'result', id: data.id, value });
                switch (`${group}.${data.method}`) {
                    case 'session.list':
                        result(sessions);
                        break;
                    case 'session.create': {
                        const session = { ...data.args[0], storage: 'fixture.jsonl' };
                        creating = session;
                        await allowCreate.promise;
                        sessions.push(session, { id: 'idle', title: 'Idle chat', storage: 'idle.jsonl' });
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
                    case 'chatRuntime.snapshot':
                        await allowSnapshot.promise;
                        result({ history: [], sequence: 0, requests: [] });
                        break;
                    case 'chatRuntime.activity':
                        result(activity);
                        break;
                    case 'chatRuntime.send': {
                        const [sessionId, prompt, requestId] = data.args;
                        sent.push({ sessionId, prompt });
                        result(requestId);
                        const publishActivity = (sessionIds: string[]) => {
                            activity = { revision: activity.revision + 1, sessionIds };
                            port1.postMessage({ kind: 'event', channel: 'chatRuntime:activity:events', payload: activity });
                        };
                        publishActivity([sessionId]);
                        finishRun = () => publishActivity([]);
                        port1.postMessage({
                            kind: 'event',
                            channel: 'chatRuntime:event:events',
                            payload: {
                                sessionId, requestId, sequence: 1,
                                event: { type: 'message_start', message: { role: 'user', content: [{ type: 'text', text: prompt }] } },
                            },
                        });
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
    const thread = () => document.querySelector('[data-slot="message-scroller"]');
    Object.assign(window, {
        async testNewChat() {
            await waitFor(composer, 'The home composer did not render');
            if (thread() || composer()!.value) throw new Error('Home must open with only an empty composer, not a conversation');
            if (sessions.length || sent.length) throw new Error('Opening the home page must not start a session');

            const prompt = 'First message';
            const input = composer()!;
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, prompt);
            input.dispatchEvent(new Event('input', { bubbles: true }));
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
            history.back();
            await waitFor(() => composer() && !composer()!.value && !thread(), 'Returning home must show an empty composer');
            if (!spinner()) throw new Error('The sidebar spinner must survive leaving the running conversation');
            finishRun!();
            await waitFor(() => !spinner(), 'The sidebar spinner must disappear when the background request settles');
            return 'Home opens the new session, updates both titles with motion preferences, and keeps the sidebar spinner visible';
        },
    });
}

contextBridge.executeInMainWorld({ func: installNewChatFixture });
