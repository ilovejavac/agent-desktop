import { useId, useState } from 'react';
import { ChevronRight, FileText } from 'lucide-react';
import { AgentActivity } from '@/shared/ui/agents/agent-activity';
import { AgentDisclosure } from '@/shared/ui/agents/agent-disclosure.tsx';
import { ReasoningText } from '@/shared/ui/agents/loading-states/reasoning-text.tsx';
import {
    Message,
    MessageBubble,
    MessageBubbleContent,
    MessageContent,
    MessageGroup,
    MessageScroller,
} from '@/shared/ui/agents/message.tsx';
import { StreamingResponse } from '@/shared/ui/agents/streaming-response.tsx';
import { ToolResult } from '@/shared/ui/agents/tool-result.tsx';
import type { ChatActivity, ChatBlock, ChatMessage, ChatRun, ChatState, ChatTextBlock } from '../model/types.ts';
import { activityLabel, activityPhrases } from '../model/activity.ts';
import { inputAttachmentFilename } from '../model/input-attachment.ts';
import { ChatMarkdown } from './chat-markdown.tsx';
import { ChatToolGroup, groupConsecutiveTools, type ToolGroups, toolTitle } from './chat-tool-group.tsx';

function ChatThinkingBlock({ block }: { block: ChatTextBlock }) {
    const working = block.status === 'streaming';
    return (
        <AgentActivity
            items={[{ id: String(block.index), type: 'text', content: <span className="whitespace-pre-wrap">{block.text}</span> }]}
            contentType="text"
            status={working ? 'working' : 'complete'}
            summary="思考"
            animateHeight
            maxHeight={working ? 20 : 120}
            className={`[&>button]:h-6 [&>div[role=status]]:h-6 ${working ? '[&>div[role=region]>div]:[mask-image:none]' : ''}`}
            contentClassName={working ? 'py-0 [&>div>div]:py-0' : 'py-1'}
        />
    );
}

function ChatContentBlock({ block, showActions = false }: { block: ChatBlock; showActions?: boolean }) {
    if (block.type === 'thinking') return <ChatThinkingBlock block={block} />;
    if (block.type === 'tool') {
        const running = block.status === 'pending' || block.status === 'running';
        return (
            <ToolResult
                tool={block.name || '工具'}
                title={running ? `正在运行 ${toolTitle(block)}` : toolTitle(block)}
                animateTitle={false}
                kind={block.name === 'bash' ? 'terminal' : 'custom'}
                status={block.status === 'pending' ? 'running' : block.status}
                meta={block.durationMs === undefined ? undefined : `${block.durationMs}ms`}
                copyText={block.output}
                maxHeight={220}
                collapseOnComplete
                defaultOpen={false}
                className="[&>button]:min-h-6 [&>button]:py-0 [&>div>div]:pt-0.5"
                contentClassName="px-2 py-1">
                {block.argumentsText && (
                    <pre className="mb-1 whitespace-pre-wrap break-words text-xs text-muted-foreground">{block.argumentsText}</pre>
                )}
                <pre className="whitespace-pre-wrap break-words font-mono text-xs">{block.output}</pre>
            </ToolResult>
        );
    }
    return (
        <StreamingResponse
            status={block.status === 'streaming' ? 'streaming' : block.status === 'complete' ? 'complete' : 'error'}
            copyText={block.text}
            showActions={showActions && block.status === 'complete'}
            contentClassName="[&_pre]:my-0 [&_pre]:rounded-none [&_pre]:border-0 [&_pre]:bg-transparent [&_pre]:p-0 [&_pre_code]:rounded-none [&_pre_code]:text-xs">
            <ChatMarkdown text={block.text} streaming={block.status === 'streaming'} />
        </StreamingResponse>
    );
}

const textOf = (message: ChatMessage) => message.blocks.map((block) => (block.type === 'text' ? block.text : '')).join('');

function userNavigationLabel(message: ChatMessage): string {
    const text = textOf(message);
    return inputAttachmentFilename(text) ?? text;
}

function ChatUserContent({ message }: { message: ChatMessage }) {
    const text = textOf(message);
    const filename = inputAttachmentFilename(text);
    if (!filename) return <div className="whitespace-pre-wrap break-words">{text}</div>;
    return (
        <div className="flex min-w-0 items-start gap-2" title={text}>
            <FileText aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0">
                <span className="block break-words font-medium">{filename}</span>
                <span className="block truncate text-xs text-muted-foreground">{text}</span>
            </span>
        </div>
    );
}

function ChatMessageRow({ message, toolGroups, actionBlock }: { message: ChatMessage; toolGroups?: ToolGroups; actionBlock?: ChatBlock }) {
    return (
        <Message from={message.role} data-turn={message.turn}>
            <MessageContent className="min-w-0 w-full">
                {message.role === 'user' ? (
                    <MessageBubble variant="soft">
                        <MessageBubbleContent>
                            <ChatUserContent message={message} />
                        </MessageBubbleContent>
                    </MessageBubble>
                ) : (
                    <div className="w-full space-y-1.5">
                        {message.blocks.map((block) => {
                            if (block.type === 'tool' && toolGroups) {
                                const group = toolGroups.get(block);
                                if (!group) return null; // This call belongs to an earlier group's disclosure.
                                if (group.tools.length > 1)
                                    return (
                                        <ChatToolGroup key={block.toolCallId} group={group}>
                                            {group.tools.map((tool) => (
                                                <ChatContentBlock key={tool.toolCallId} block={tool} />
                                            ))}
                                        </ChatToolGroup>
                                    );
                            }
                            return (
                                <ChatContentBlock key={`${block.index}:${block.type}`} block={block} showActions={block === actionBlock} />
                            );
                        })}
                        {message.error && (
                            <p role="alert" className="text-sm text-destructive">
                                {message.error}
                            </p>
                        )}
                    </div>
                )}
            </MessageContent>
        </Message>
    );
}

function ChatAssistantMessages({
    messages,
    toolGroups = groupConsecutiveTools(messages),
}: {
    messages: ChatMessage[];
    toolGroups?: ToolGroups;
}) {
    return (
        <>
            {messages
                .filter((message) => message.error || message.blocks.some((block) => block.type !== 'tool' || toolGroups.has(block)))
                .map((message) => (
                    <ChatMessageRow key={message.id} message={message} toolGroups={toolGroups} />
                ))}
        </>
    );
}

function ChatRunLoading({ activity }: { activity?: ChatActivity }) {
    return (
        <div data-slot="chat-run-loading" className="sticky top-0 z-10 w-full shrink-0 bg-background py-1">
            <span
                role="status"
                aria-label={activityLabel(activity)}
                className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <span data-slot="chat-activity-text" className="font-medium">
                    <ReasoningText
                        phrases={activityPhrases(activity)}
                        variant="random"
                        shuffle
                        interval={3600}
                        indicator={<span />}
                        className="[&>span:first-child]:hidden"
                    />
                </span>
            </span>
        </div>
    );
}

function ChatRunContent({ messages, run, activity }: { messages: ChatMessage[]; run?: ChatRun; activity?: ChatActivity }) {
    const [open, setOpen] = useState(false);
    // Reopening a completed record resets nested disclosures to collapsed.
    const [reviewing, setReviewing] = useState(run?.status === 'complete');
    const contentId = useId();
    const triggerId = `${contentId}-trigger`;
    const complete = run?.status === 'complete';
    const expanded = !complete || open;
    const assistants = messages.filter((message) => message.role === 'assistant');
    const finalTurn = assistants.at(-1)?.turn;
    // Keep the same disclosure and message instances across completion so old
    // collapsed groups do not remount and flash open when the run settles.
    const history = complete
        ? assistants
              .map((message) => ({
                  ...message,
                  blocks: message.blocks.filter((block) => message.turn !== finalTurn || block.type !== 'text'),
              }))
              .filter((message) => message.blocks.length || message.error)
        : assistants;
    const answers = complete
        ? assistants
              .filter((message) => message.turn === finalTurn)
              .map((message) => ({ ...message, blocks: message.blocks.filter((block) => block.type === 'text') }))
              .filter((message) => message.blocks.length)
        : [];
    const actionBlock = answers.at(-1)?.blocks.at(-1);
    const seconds = run ? Math.max(0, Math.floor(((run.endedAt ?? run.startedAt) - run.startedAt) / 1000)) : 0;
    const duration =
        seconds < 60
            ? `${seconds}秒`
            : seconds < 3600
              ? `${Math.floor(seconds / 60)}分 ${seconds % 60}秒`
              : `${Math.floor(seconds / 3600)}小时 ${Math.floor((seconds % 3600) / 60)}分 ${seconds % 60}秒`;

    return (
        <>
            {messages
                .filter((message) => message.role === 'user')
                .map((message) => (
                    <ChatMessageRow key={message.id} message={message} />
                ))}
            {run?.status === 'running' && <ChatRunLoading activity={activity} />}
            <div data-slot={complete && history.length > 0 ? 'chat-run-history' : undefined} className="w-full">
                {complete && history.length > 0 && (
                    <button
                        id={triggerId}
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={contentId}
                        onClick={() => {
                            if (!expanded) setReviewing(true);
                            setOpen(!expanded);
                        }}
                        className="flex min-h-6 w-full items-center gap-1 rounded-md text-sm leading-6 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                        <span>用时 {duration}</span>
                        <ChevronRight aria-hidden="true" className={`size-3.5 ${expanded ? 'rotate-90' : ''}`} />
                    </button>
                )}
                <AgentDisclosure
                    id={contentId}
                    role="region"
                    aria-labelledby={complete && history.length > 0 ? triggerId : undefined}
                    open={expanded}
                    animateHeight>
                    <MessageGroup spacing="compact" className="gap-1 py-1">
                        <ChatAssistantMessages
                            key={reviewing ? 'review' : 'live'}
                            messages={history}
                            toolGroups={groupConsecutiveTools(assistants)}
                        />
                    </MessageGroup>
                </AgentDisclosure>
            </div>
            {complete && history.length === 0 && <p className="text-sm leading-6 text-muted-foreground">用时 {duration}</p>}
            {answers.length > 0 && (
                <div data-slot="chat-final-answer" className="w-full space-y-4">
                    {answers.map((message) => (
                        <ChatMessageRow key={message.id} message={message} actionBlock={actionBlock} />
                    ))}
                </div>
            )}
        </>
    );
}

/** Displays the current state on every update, including unfinished content blocks. */
export function ChatWindow({ state }: { state: ChatState }) {
    const exchanges: { messages: ChatMessage[]; run?: ChatRun }[] = [];
    const runsByNewest = [...state.runs].reverse();
    for (const [index, message] of state.messages.entries()) {
        const run = runsByNewest.find((run) => run.startMessage <= index);
        if (message.role === 'user' || exchanges.length === 0 || run !== exchanges.at(-1)?.run) exchanges.push({ messages: [], run });
        exchanges[exchanges.length - 1].messages.push(message);
    }
    const pendingRun = state.runs.at(-1);
    if (pendingRun?.status === 'running' && !exchanges.some((exchange) => exchange.run === pendingRun)) {
        exchanges.push({ messages: [], run: pendingRun });
    }
    return (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <MessageScroller
                busy={state.status === 'running'}
                navigation="rail"
                railSide="left"
                navigationSelector='[data-slot="chat-exchange"]'
                navigationAlign="start"
                className="min-h-0 flex-1 overflow-hidden"
                contentClassName="mx-auto w-full max-w-3xl p-4">
                <MessageGroup spacing="default">
                    {exchanges.map(({ messages, run }) => (
                        <div
                            key={run ? `run:${run.startMessage}:${run.startedAt}` : messages[0].id}
                            data-slot="chat-exchange"
                            data-navigation-label={messages[0]?.role === 'user' ? userNavigationLabel(messages[0]) : 'Agent'}
                            data-navigation-description={
                                [...messages]
                                    .reverse()
                                    .filter((message) => message.role === 'assistant')
                                    .map(textOf)
                                    .find(Boolean) ?? ''
                            }>
                            <MessageGroup spacing="compact" className="gap-1">
                                <ChatRunContent messages={messages} run={run} activity={state.activity} />
                            </MessageGroup>
                        </div>
                    ))}
                </MessageGroup>
                {state.error && (
                    <p role="alert" className="mt-3 text-sm text-destructive">
                        {state.error}
                    </p>
                )}
                {state.status === 'cancelled' && (
                    <p role="status" className="mt-3 text-sm text-muted-foreground">
                        已停止
                    </p>
                )}
            </MessageScroller>
        </div>
    );
}
