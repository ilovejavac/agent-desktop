import { Fragment, useId, useState } from 'react';
import { ChevronRight, FileText, LoaderCircle, Minimize2, Pause } from 'lucide-react';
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
import { AnimatedBadge, type AnimatedBadgeStatus } from '@/shared/ui/motion/animated-badge.tsx';
import { AttachmentUpload, type AttachmentUploadKind } from '@/shared/ui/motion/attachment-upload.tsx';
import type { ChatActivity, ChatBlock, ChatCompaction, ChatMessage, ChatRun, ChatState, ChatTextBlock } from '../model/types.ts';
import { activityLabel, activityPhrases } from '../model/activity.ts';
import { chatDraftText, parseChatSkillReferences } from '../model/draft.ts';
import { inputAttachmentFilename } from '../model/input-attachment.ts';
import { hasAssistantText } from '../model/run-output.ts';
import { parseUserPrompt } from '../model/user-prompt.ts';
import { ChatMarkdown } from './chat-markdown.tsx';
import { ChatSkillChip } from './chat-skill-chip.tsx';
import { ChatToolGroup, groupConsecutiveTools, type ToolGroups, toolTitle } from './chat-tool-group.tsx';

const messageImageLabel = '消息图片';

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
    if (block.type === 'image') {
        if (!/^image\/(png|jpeg|gif|webp|avif)$/.test(block.mimeType)) return null;
        return (
            <img alt={messageImageLabel} className="max-h-96 max-w-full rounded-md" src={`data:${block.mimeType};base64,${block.data}`} />
        );
    }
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
const userTextOf = (message: ChatMessage) => message.originalText ?? textOf(message);

function attachmentKind(name: string): AttachmentUploadKind {
    if (/\.(?:avif|bmp|gif|heic|heif|ico|jpe?g|png|svg|tiff?|webp)$/i.test(name)) return 'image';
    if (/\.(?:aac|aiff?|flac|m4a|mid|midi|mp3|oga|ogg|opus|wav|wma)$/i.test(name)) return 'audio';
    return 'file';
}

function userNavigationLabel(messages: ChatMessage[]): string | undefined {
    for (const message of messages) {
        if (message.role !== 'user') continue;
        const parsed = parseUserPrompt(userTextOf(message));
        const text = parsed.text.trim();
        if (text) return inputAttachmentFilename(text) ?? chatDraftText(parseChatSkillReferences(text));
        const first = parsed.attachments[0];
        if (first) return parsed.attachments.length === 1 ? first.name : `${first.name} 等 ${parsed.attachments.length} 个附件`;
        if (message.blocks.some((block) => block.type === 'image')) return messageImageLabel;
    }
}

function ChatUserContent({ text }: { text: string }) {
    const filename = inputAttachmentFilename(text);
    if (!filename) {
        return (
            <div className="whitespace-pre-wrap break-words">
                {parseChatSkillReferences(text).map((part, index) =>
                    typeof part === 'string' ? (
                        <Fragment key={index}>{part}</Fragment>
                    ) : (
                        <ChatSkillChip key={index} name={part.name} />
                    ),
                )}
            </div>
        );
    }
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
    const parsed = message.role === 'user' ? parseUserPrompt(userTextOf(message)) : undefined;
    return (
        <Message from={message.role === 'user' ? 'user' : 'assistant'} data-turn={message.turn}>
            <MessageContent className="min-w-0 w-full">
                {parsed ? (
                    <MessageBubble variant="soft">
                        <MessageBubbleContent>
                            {parsed.attachments.length > 0 ? (
                                <AttachmentUpload
                                    variant="inline"
                                    readOnly
                                    className={parsed.text ? 'mb-2' : undefined}
                                    value={parsed.attachments.map(({ name, path }, index) => ({
                                        id: `${index}:${name}`,
                                        name,
                                        href: path,
                                        kind: attachmentKind(name),
                                    }))}
                                />
                            ) : message.blocks.some((block) => block.type === 'image') ? (
                                <div className={parsed.text ? 'mb-2' : undefined}>
                                    {message.blocks.filter((block) => block.type === 'image').map((block) => (
                                        <ChatContentBlock key={block.index} block={block} />
                                    ))}
                                </div>
                            ) : null}
                            {parsed.text && <ChatUserContent text={parsed.text} />}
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
                                <ChatContentBlock
                                    key={block.type === 'tool' ? block.toolCallId : `${block.index}:${block.type}`}
                                    block={block}
                                    showActions={block === actionBlock}
                                />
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

function ChatActivityText({ activity, className = '' }: { activity?: ChatActivity; className?: string }) {
    return (
        <ReasoningText
            phrases={activityPhrases(activity)}
            variant="random"
            shuffle
            interval={3600}
            indicator={<span />}
            className={`[&>span:first-child]:hidden ${className}`}
        />
    );
}

function ChatRunLoading({ activity }: { activity?: ChatActivity }) {
    return (
        <div
            data-slot="chat-run-loading"
            title={activity?.phase === 'retrying' ? `${activity.error} · ${activity.delayMs} ms` : undefined}
            className="sticky top-0 z-10 w-full shrink-0 bg-background py-1">
            <span
                role="status"
                aria-label={activityLabel(activity)}
                className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <span data-slot="chat-activity-text" className="font-medium">
                    <ChatActivityText activity={activity} />
                </span>
            </span>
        </div>
    );
}

type ChatRunRecord = {
    key: string;
    run: ChatRun;
    messages: ChatMessage[];
    isLastSegment: boolean;
    startedAt: number;
    endedAt?: number;
    segmentStart?: number;
    segmentEnd?: number;
};
type ChatExchange = [ChatRunRecord, ...ChatRunRecord[]];

function runPauseLabel({ run, messages }: ChatRunRecord): string | undefined {
    if (run.status !== 'cancelled') return;
    if (run.endedAt === undefined) return '运行未记录结束';
    return hasAssistantText(messages) ? '已停止' : '已暂停';
}

type ChatRunSection = { after?: ChatCompactionRecord; runs: { id: string; messages: ChatMessage[]; pause?: string }[] };

function splitRunContent(exchange: ChatExchange, compactions: Map<string, ChatCompactionRecord[]>): ChatRunSection[] {
    const sections: ChatRunSection[] = [{ runs: [] }];
    for (const segment of exchange) {
        const records = compactions.get(segment.run.id) ?? [];
        const messagesBySection = Array.from({ length: records.length + 1 }, (): ChatMessage[] => []);
        const sectionAt = (seq?: number) => (seq === undefined ? 0 : records.findLastIndex((record) => record.seq < seq) + 1);
        for (const message of segment.messages) {
            if (message.role !== 'assistant') continue;
            if (!records.length) {
                messagesBySection[0].push(message);
                continue;
            }
            const messageSection = sectionAt(message.seq);
            const sectionsByMessage = new Map<number, ChatBlock[]>();
            for (const block of message.blocks) {
                const index = block.type === 'tool' && block.seq !== undefined ? sectionAt(block.seq) : messageSection;
                const blocks = sectionsByMessage.get(index) ?? [];
                blocks.push(block);
                sectionsByMessage.set(index, blocks);
            }
            if (message.error && !sectionsByMessage.has(messageSection)) sectionsByMessage.set(messageSection, []);
            for (const [index, blocks] of sectionsByMessage) {
                messagesBySection[index].push({ ...message, blocks, error: index === messageSection ? message.error : undefined });
            }
        }
        for (const [index, messages] of messagesBySection.entries()) {
            if (index) sections.push({ after: records[index - 1], runs: [] });
            const pause = index === records.length && segment !== exchange.at(-1) ? runPauseLabel(segment) : undefined;
            if (messages.length || pause) sections.at(-1)!.runs.push({ id: segment.run.id, messages, pause });
        }
    }
    return sections;
}

function ChatRunContent({
    exchange,
    durationMs,
    compactions,
    activeRunId,
    showPause = true,
    settledOverride,
    segmentStart,
    segmentEnd,
}: {
    exchange: ChatExchange;
    durationMs?: number;
    compactions: Map<string, ChatCompactionRecord[]>;
    activeRunId?: string;
    showPause?: boolean;
    settledOverride?: boolean;
    segmentStart?: number;
    segmentEnd?: number;
}) {
    const last = exchange[exchange.length - 1];
    const { run, messages } = last;
    const settled = settledOverride ?? (run.status === 'complete' || run.status === 'cancelled');
    const [openRunId, setOpenRunId] = useState<string>();
    // Reopening a completed record resets nested disclosures to collapsed.
    const [reviewing, setReviewing] = useState(settled);
    const contentId = useId();
    const triggerId = `${contentId}-trigger`;
    const expanded = !settled || openRunId === run.id;
    const assistants = messages.filter((message) => message.role === 'assistant');
    const finalTurn = run.turns.at(-1)?.index ?? assistants.at(-1)?.turn;
    const isFinalTurn = (message: ChatMessage) => message.turn === finalTurn;
    // Keep the same disclosure and message instances across completion so old
    // collapsed groups do not remount and flash open when the run settles.
    const scopedCompactions = new Map(compactions);
    const runCompactions = compactions.get(run.id);
    if (runCompactions && (segmentStart !== undefined || segmentEnd !== undefined)) {
        scopedCompactions.set(
            run.id,
            runCompactions.filter(
                ({ seq }) => (segmentStart === undefined || seq >= segmentStart) && (segmentEnd === undefined || seq < segmentEnd),
            ),
        );
    }
    const sections = splitRunContent(exchange, scopedCompactions).map(({ after, runs }) => ({
        after,
        history: runs.map(({ id, messages: full, pause }) => {
            const visible =
                settled && id === run.id
                    ? full.map((message) => ({
                          ...message,
                          blocks: message.blocks.filter(
                              (block) => !isFinalTurn(message) || (block.type !== 'text' && block.type !== 'image'),
                          ),
                      }))
                    : full;
            return { id, full, visible, pause };
        }),
    }));
    const historyIds = sections.flatMap(({ history }, index) =>
        history.some(({ visible, pause }) => pause || visible.some((message) => message.blocks.length || message.error))
            ? [`${contentId}-${index}`]
            : [],
    );
    const hasHistory = historyIds.length > 0;
    const currentPause = runPauseLabel(last);
    const actionBlock =
        run.status === 'complete'
            ? assistants
                  .findLast(
                      (message) => isFinalTurn(message) && message.blocks.some((block) => block.type === 'text' || block.type === 'image'),
                  )
                  ?.blocks.findLast((block) => block.type === 'text' || block.type === 'image')
            : undefined;
    const seconds = durationMs === undefined ? undefined : Math.floor(durationMs / 1000);
    const duration =
        seconds === undefined
            ? undefined
            : seconds < 60
              ? `${seconds}秒`
              : seconds < 3600
                ? `${Math.floor(seconds / 60)}分 ${seconds % 60}秒`
                : `${Math.floor(seconds / 3600)}小时 ${Math.floor((seconds % 3600) / 60)}分 ${seconds % 60}秒`;
    const durationLabel = duration && `用时 ${duration}`;

    return (
        <>
            <div data-slot={settled && hasHistory ? 'chat-run-history' : undefined} className="w-full">
                {settled && hasHistory && (
                    <button
                        id={triggerId}
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={historyIds.join(' ')}
                        onClick={() => {
                            if (!expanded) setReviewing(true);
                            setOpenRunId(expanded ? undefined : run.id);
                        }}
                        className="flex min-h-6 w-full items-center gap-1 rounded-md text-sm leading-6 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                        <span>{durationLabel ?? '执行记录'}</span>
                        <ChevronRight aria-hidden="true" className={`size-3.5 ${expanded ? 'rotate-90' : ''}`} />
                    </button>
                )}
                {settled && !hasHistory && durationLabel && <p className="text-sm leading-6 text-muted-foreground">{durationLabel}</p>}
                {sections.map(({ after, history }, index) => {
                    const sectionId = `${contentId}-${index}`;
                    const answers = settled
                        ? (history.find(({ id }) => id === run.id)?.full ?? [])
                              .filter(isFinalTurn)
                              .map((message) => ({
                                  ...message,
                                  blocks: message.blocks.filter((block) => block.type === 'text' || block.type === 'image'),
                              }))
                              .filter((message) => message.blocks.length)
                        : [];
                    return (
                        <Fragment key={after ? `compaction:${after.id}` : 'start'}>
                            {after && <ChatCompactionMarker event={after.event} activeRunId={activeRunId} />}
                            {historyIds.includes(sectionId) && (
                                <AgentDisclosure
                                    id={sectionId}
                                    role="region"
                                    aria-labelledby={settled ? triggerId : undefined}
                                    open={expanded}
                                    animateHeight>
                                    <MessageGroup spacing="compact" className="gap-1 py-1">
                                        {history.map(({ id, full, visible, pause }) => (
                                            <Fragment key={id}>
                                                <ChatAssistantMessages
                                                    key={reviewing ? 'review' : 'live'}
                                                    messages={visible}
                                                    toolGroups={groupConsecutiveTools(full)}
                                                />
                                                {pause && <ChatStatusMarker label={pause} kind="pause" tone="neutral" />}
                                            </Fragment>
                                        ))}
                                    </MessageGroup>
                                </AgentDisclosure>
                            )}
                            {answers.length > 0 && (
                                <div data-slot="chat-final-answer" className="w-full space-y-4">
                                    {answers.map((message) => (
                                        <ChatMessageRow key={message.id} message={message} actionBlock={actionBlock} />
                                    ))}
                                </div>
                            )}
                        </Fragment>
                    );
                })}
            </div>
            {showPause && currentPause && <ChatStatusMarker label={currentPause} kind="pause" tone="neutral" announce />}
        </>
    );
}

const compactionLabels = {
    succeeded: '已压缩上下文',
    failed: '上下文压缩失败',
    cancelled: '上下文压缩已取消',
    unknown: '上下文压缩结果未知',
};

function ChatStatusMarker({
    label,
    tone,
    kind = 'compaction',
    announce = false,
    activity,
}: {
    label: string;
    tone: AnimatedBadgeStatus;
    kind?: 'compaction' | 'pause';
    announce?: boolean;
    activity?: ChatActivity;
}) {
    const Icon = kind === 'pause' ? Pause : Minimize2;
    const icon =
        tone === 'loading' ? (
            <LoaderCircle className="size-3 motion-safe:animate-spin" />
        ) : tone === 'neutral' ? (
            <Icon className="size-3" />
        ) : undefined;
    return (
        <div data-slot={kind === 'pause' ? 'chat-run-pause' : 'chat-compaction'} className="flex w-full min-w-0 items-center gap-2 py-1">
            <span aria-hidden="true" className="h-px flex-1 bg-border/70" />
            <AnimatedBadge
                role={announce && !activity ? 'status' : undefined}
                size="sm"
                status={tone}
                contentKey={label}
                pulse={false}
                icon={icon}
                className="text-xs">
                {activity ? (
                    <span data-slot="chat-compaction-progress">
                        <ChatActivityText activity={activity} className="text-xs text-inherit [&>span>span.invisible]:hidden" />
                    </span>
                ) : (
                    label
                )}
            </AnimatedBadge>
            <span aria-hidden="true" className="h-px flex-1 bg-border/70" />
        </div>
    );
}

function isCompactionFallback(event: ChatCompaction): boolean {
    return (
        event.type === 'context.compaction.ended' &&
        event.payload.trigger === 'automatic' &&
        (event.payload.status === 'failed' || event.payload.status === 'skipped') &&
        !!event.payload.error?.message.includes('trying the next preferred compaction method')
    );
}

type ChatCompactionRecord = { id: string; seq: number; event: ChatCompaction };

function continuesCompaction(previous: ChatCompaction, next: ChatCompactionRecord): boolean {
    if (
        previous.type !== 'context.compaction.ended' ||
        previous.payload.trigger !== 'automatic' ||
        next.event.payload.trigger !== 'automatic' ||
        previous.sessionId !== next.event.sessionId ||
        previous.runId !== next.event.runId ||
        next.seq <= previous.seq
    )
        return false;
    return isCompactionFallback(previous) || (previous.payload.status === 'skipped' && next.seq === previous.seq + 1);
}

function groupCompactionAttempts(attempts: ChatCompaction[]): ChatCompactionRecord[] {
    const records: ChatCompactionRecord[] = [];
    const ordered = attempts
        .map((event) => ({
            id: event.payload.compactionId,
            seq: event.type === 'context.compaction.ended' ? (event.startedSeq ?? event.seq) : event.seq,
            event,
        }))
        .sort((left, right) => left.seq - right.seq);
    for (const record of ordered) {
        const previous = records.at(-1);
        if (previous && continuesCompaction(previous.event, record)) {
            previous.event = record.event;
        } else {
            records.push(record);
        }
    }
    return records;
}

function isCompacting(event: ChatCompaction, activeRunId?: string): boolean {
    if (event.type === 'context.compaction.started') return !event.missingEnd;
    return activeRunId !== undefined && event.runId === activeRunId && isCompactionFallback(event);
}

function ChatCompactionMarker({ event, activeRunId }: { event: ChatCompaction; activeRunId?: string }) {
    const pending = isCompacting(event, activeRunId);
    const outcome = !pending && event.type === 'context.compaction.ended' ? event.payload.status : undefined;
    const status = outcome === 'skipped' ? 'failed' : outcome;
    const label = status ? compactionLabels[status] : pending ? activityLabel({ phase: 'compacting' }) : '上下文压缩未记录结果';
    return (
        <ChatStatusMarker
            label={label}
            tone={pending ? 'loading' : status === 'failed' ? 'warning' : 'neutral'}
            activity={pending ? { phase: 'compacting' } : undefined}
            announce
        />
    );
}

function groupChatExchanges({ runs, messages }: ChatState): ChatExchange[] {
    const messagesByRun = new Map<string, ChatMessage[]>();
    for (const message of messages) {
        if (message.role === 'system') continue;
        const existing = messagesByRun.get(message.runId);
        if (existing) existing.push(message);
        else messagesByRun.set(message.runId, [message]);
    }

    const records: ChatRunRecord[] = [];
    for (const run of runs) {
        const runMessages = messagesByRun.get(run.id) ?? [];
        const userIndexes = runMessages.flatMap((message, index) => (message.role === 'user' ? [index] : []));
        const starts = [0, ...userIndexes.slice(1)];
        for (const [index, start] of starts.entries()) {
            const end = starts[index + 1] ?? runMessages.length;
            records.push({
                key: starts.length === 1 ? run.id : `${run.id}:${index}`,
                run,
                messages: runMessages.slice(start, end),
                isLastSegment: index === starts.length - 1,
                startedAt: index === 0 ? run.startedAt : (runMessages[start]?.timestamp ?? run.startedAt),
                endedAt: index + 1 < starts.length ? runMessages[starts[index + 1]]?.timestamp : run.endedAt,
                segmentStart: starts.length === 1 ? undefined : runMessages[start]?.seq,
                segmentEnd: index + 1 < starts.length ? runMessages[starts[index + 1]]?.seq : undefined,
            });
        }
    }

    const exchanges: ChatExchange[] = [];
    for (const record of records) {
        const exchange = exchanges.at(-1);
        const previous = exchange?.at(-1);
        if (
            exchange &&
            previous &&
            (previous.run.id === record.run.id ||
                (record.run.resumed && !hasAssistantText(previous.messages) && !record.messages.some(({ role }) => role === 'user')))
        )
            exchange.push(record);
        else exchanges.push([record]);
    }
    return exchanges;
}

function groupExchangeSegments(exchange: ChatExchange): ChatExchange[] {
    const groups: ChatExchange[] = [];
    for (const segment of exchange) {
        const current = groups.at(-1);
        if (!current || segment.messages.some(({ role }) => role === 'user') || !segment.run.resumed) groups.push([segment]);
        else current.push(segment);
    }
    return groups;
}

function hasExecutionActivity(messages: ChatMessage[]): boolean {
    return messages.some(
        (message) => message.role === 'assistant' && message.blocks.some((block) => block.type === 'thinking' || block.type === 'tool'),
    );
}

function segmentDuration(group: ChatExchange): number | undefined {
    const endedAt = group.at(-1)?.endedAt;
    if (endedAt === undefined) return undefined;
    const runId = group[0].run.id;
    if (group.every(({ run }) => run.id === runId)) return Math.max(0, endedAt - group[0].startedAt);
    return group.reduce(
        (total, segment) => (segment.endedAt === undefined ? total : total + Math.max(0, segment.endedAt - segment.startedAt)),
        0,
    );
}

/** Displays the current state on every update, including unfinished content blocks. */
export function ChatWindow({ state }: { state: ChatState }) {
    const exchanges = groupChatExchanges(state);
    const compactionsByRun = new Map<string, ChatCompaction[]>(state.runs.map(({ id }) => [id, []]));
    const standaloneCompactions: ChatCompaction[] = [];
    for (const event of Object.values(state.compactions)) {
        const records = event.runId ? compactionsByRun.get(event.runId) : undefined;
        (records ?? standaloneCompactions).push(event);
    }
    const compactionRecords = new Map([...compactionsByRun].map(([runId, attempts]) => [runId, groupCompactionAttempts(attempts)]));
    return (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <MessageScroller
                busy={state.status === 'running'}
                navigation="rail"
                railSide="left"
                navigationSelector='[data-slot="chat-exchange"][data-navigation-label]'
                navigationAlign="start"
                className="min-h-0 flex-1 overflow-hidden"
                contentClassName="mx-auto w-full max-w-3xl p-4">
                <MessageGroup spacing="default">
                    {exchanges.map((exchange) => {
                        const first = exchange[0];
                        const { run } = exchange[exchange.length - 1];
                        const assistants = exchange.flatMap(({ messages }) => messages.filter((message) => message.role === 'assistant'));
                        const description = assistants.map(textOf).findLast((text) => text.trim()) ?? '';
                        const running = exchange.at(-1)?.isLastSegment === true && run.status === 'running';
                        const activeRunId = running ? run.id : undefined;
                        const compacting = running && compactionRecords.get(run.id)?.some(({ event }) => isCompacting(event, activeRunId));
                        const segments = groupExchangeSegments(exchange);
                        return (
                            <div
                                key={first.key}
                                data-slot="chat-exchange"
                                data-navigation-label={userNavigationLabel(exchange.flatMap(({ messages }) => messages))}
                                data-navigation-description={description}>
                                <MessageGroup spacing="compact" className="gap-1">
                                    {segments.map((group, index) => {
                                        const segment = group[0];
                                        const lastGroup = index === segments.length - 1;
                                        const endedAt = group.at(-1)?.endedAt;
                                        const durationMs = hasExecutionActivity(group.flatMap(({ messages }) => messages))
                                            ? segmentDuration(group)
                                            : undefined;
                                        return (
                                            <Fragment key={segment.key}>
                                                {segment.messages
                                                    .filter((message) => message.role === 'user')
                                                    .map((message) => (
                                                        <ChatMessageRow key={message.id} message={message} />
                                                    ))}
                                                {lastGroup && running && !compacting && <ChatRunLoading activity={state.activity} />}
                                                <ChatRunContent
                                                    exchange={group}
                                                    durationMs={durationMs}
                                                    compactions={compactionRecords}
                                                    activeRunId={activeRunId}
                                                    showPause={lastGroup}
                                                    settledOverride={!segment.isLastSegment && endedAt !== undefined ? true : undefined}
                                                    segmentStart={segment.segmentStart}
                                                    segmentEnd={segment.segmentEnd}
                                                />
                                            </Fragment>
                                        );
                                    })}
                                </MessageGroup>
                            </div>
                        );
                    })}
                </MessageGroup>
                {groupCompactionAttempts(standaloneCompactions).map(({ id, event }) => (
                    <ChatCompactionMarker key={id} event={event} />
                ))}
                {state.error && (
                    <p role="alert" className="mt-3 text-sm text-destructive">
                        {state.error}
                    </p>
                )}
                {state.status === 'cancelled' && state.runs.at(-1)?.status !== 'cancelled' && (
                    <p role="status" className="mt-3 text-sm text-muted-foreground">
                        已停止
                    </p>
                )}
            </MessageScroller>
        </div>
    );
}
