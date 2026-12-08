import { type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ChatArtifact,
    type ChatPrompt,
    ChatInput,
    ChatSession,
    type ChatSourceFactory,
    type ChatState,
    ChatWindow,
    connectDesktopChat,
    hasInitialPrompt,
    isLatestRunResumable,
    prepareUserPrompt,
    takeInitialPromptPayload,
    useChat,
} from '@/features/chat';
import { desktop, isDesktop } from '@/shared/lib/ipc.ts';

export function ChatView({ session, createSource }: { session: string; createSource?: ChatSourceFactory }) {
    if (isDesktop && !createSource) return <DesktopChatView key={session} session={session} />;
    if (!createSource) return <ChatLayout state={emptyChat} />;
    return <SourceChatView session={session} createSource={createSource} />;
}

export function NewChatView({ focusRequest, onCreate }: { focusRequest?: string; onCreate: (prompt: ChatPrompt) => Promise<void> }) {
    const { t } = useTranslation();
    const [error, setError] = useState<string>();

    return (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                <h2 className="mx-auto my-auto w-full max-w-3xl px-4 py-8 text-center text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
                    {t('chat.welcome')}
                </h2>
            </div>
            {error && <ChatError message={t('chat.newSessionError', { error })} />}
            <ChatInput
                focusRequest={focusRequest}
                onSend={onCreate}
                onError={(cause) => setError(cause === undefined ? undefined : cause instanceof Error ? cause.message : String(cause))}
            />
        </div>
    );
}

function SourceChatView({ session, createSource }: { session: string; createSource: ChatSourceFactory }) {
    const chat = useChat(session);
    return (
        <ChatLayout state={chat.state}>
            <ChatInput
                busy={chat.state.status === 'running'}
                onSend={async (input) => {
                    const prompt = await prepareUserPrompt(input.draft, input.attachments);
                    void chat.run((receive, signal) => createSource(prompt, session)(receive, signal));
                }}
                onStop={chat.stop}
            />
        </ChatLayout>
    );
}

function DesktopChatView({ session }: { session: string }) {
    const [chat] = useState(() => new ChatSession());
    const state = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
    const [error, setError] = useState<string>();
    const [starting, setStarting] = useState(() => hasInitialPrompt(session));
    const connection = useRef<ReturnType<typeof connectDesktopChat>>(null);
    const reportError = useCallback((cause?: unknown) => {
        setError(cause === undefined ? undefined : cause instanceof Error ? cause.message : String(cause));
    }, []);

    useEffect(() => {
        const current = connectDesktopChat(chat, session, reportError);
        const lifetime = new AbortController();
        connection.current = current;
        void takeInitialPromptPayload(session, current.ready, lifetime.signal)
            .then(async (initial) => {
                if (lifetime.signal.aborted) return;
                try {
                    if (initial !== undefined) await current.send(initial.prompt, undefined, undefined, initial.attachments, true);
                } finally {
                    if (!lifetime.signal.aborted) setStarting(false);
                }
            })
            .catch((cause) => {
                if (!lifetime.signal.aborted) reportError(cause);
            });
        return () => {
            lifetime.abort();
            connection.current = null;
            current.dispose();
        };
    }, [chat, reportError, session]);

    return (
        <ChatLayout state={state} error={error && `聊天服务错误：${error}`}>
            <ChatInput
                sessionId={session}
                busy={state.status === 'running'}
                allowWhileBusy
                disabled={starting}
                contextWindow={state.contextWindow}
                usage={state.contextUsage?.usage}
                onSend={async (input, mode, selection) => {
                    const prompt = await prepareUserPrompt(input.draft, input.attachments, desktop.textFile.write);
                    return (await connection.current?.send(prompt, mode, selection, input.attachments)) ?? false;
                }}
                showResume={isLatestRunResumable(state)}
                onResume={
                    state.canResume
                        ? async (selection) => {
                              await connection.current?.resume(selection);
                          }
                        : undefined
                }
                onError={reportError}
                onStop={() => void connection.current?.stop().catch(reportError)}
            />
        </ChatLayout>
    );
}

const emptyChat = new ChatSession().getSnapshot();

function ChatLayout({ state, error, children }: { state: ChatState; error?: string; children?: ReactNode }) {
    return (
        <>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <ChatWindow state={state} />
                {error && <ChatError message={error} />}
                {children}
            </div>
            <div>
                <ChatArtifact />
            </div>
        </>
    );
}

function ChatError({ message }: { message: string }) {
    return (
        <p className="mx-auto w-full max-w-3xl px-4 text-sm text-destructive" role="alert">
            {message}
        </p>
    );
}
