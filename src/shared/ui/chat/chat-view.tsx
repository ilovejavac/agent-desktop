import { type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ChatArtifact,
    ChatInput,
    ChatSession,
    type ChatSourceFactory,
    type ChatState,
    ChatWindow,
    connectDesktopChat,
    hasInitialPrompt,
    isLatestRunResumable,
    takeInitialPrompt,
    useChat,
} from '@/features/chat';
import { isDesktop } from '@/shared/lib/ipc.ts';

export function ChatView({ session, createSource }: { session: string; createSource?: ChatSourceFactory }) {
    if (isDesktop && !createSource) return <DesktopChatView key={session} session={session} />;
    if (!createSource) return <ChatLayout state={emptyChat} />;
    return <SourceChatView session={session} createSource={createSource} />;
}

export function NewChatView({ focusRequest, onCreate }: { focusRequest?: string; onCreate: (originalInput: string) => Promise<void> }) {
    const { t } = useTranslation();
    const [error, setError] = useState<string>();

    return (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                <h2 className="mx-auto my-auto w-full max-w-3xl px-4 py-8 text-center text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                    {t('chat.welcome')}
                </h2>
            </div>
            {error && <ChatError message={t('chat.newSessionError', { error })} />}
            <ChatInput
                focusRequest={focusRequest}
                onSend={(_prompt, originalInput) => onCreate(originalInput)}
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
                onSend={(prompt) => void chat.run((receive, signal) => createSource(prompt, session)(receive, signal))}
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
        void takeInitialPrompt(session, current.ready, lifetime.signal)
            .then(async (prompt) => {
                if (lifetime.signal.aborted) return;
                try {
                    if (prompt !== undefined) await current.send(prompt);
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
                busy={state.status === 'running'}
                allowWhileBusy
                disabled={starting}
                saveLongInput
                contextWindow={state.contextWindow}
                usage={state.contextUsage?.usage}
                onSend={async (prompt, _originalInput, mode, selection) =>
                    (await connection.current?.send(prompt, mode, selection)) ?? false
                }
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
