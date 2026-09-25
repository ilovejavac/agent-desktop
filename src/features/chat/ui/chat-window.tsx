import {
    Message,
    MessageBubble,
    MessageBubbleContent,
    MessageContent, MessageFooter,
    MessageGroup, MessageHeader
} from "@/shared/ui/agents/message.tsx";
import {useReducedMotion} from "motion/react";
import {AgentActivity, AgentActivityItem} from "@/shared/ui/agents/agent-activity";
import {RotateCcw} from "lucide-react";
import { StreamingResponse } from "@/shared/ui/agents/streaming-response";
import {CitationItem} from "@/shared/ui/agents/citations.tsx";
import {ToolResult, type ToolResultStatus, ToolResultOutput} from "@/shared/ui/agents/tool-result.tsx";

export function MessageUsage() {
    return (
        <MessageGroup spacing="default">
            <Message from="user" animateIn>
                <MessageContent>
                    <MessageHeader>
                        <span>Now</span>
                    </MessageHeader>
                    <MessageBubble variant="solid">
                        <MessageBubbleContent>
                            Can you summarize the release notes?
                        </MessageBubbleContent>
                    </MessageBubble>
                    <MessageFooter>Delivered</MessageFooter>
                </MessageContent>
            </Message>

            <Message from="assistant">
                <MessageContent>
                    <MessageHeader>
                        <span>Just now</span>
                    </MessageHeader>
                    <MessageBubble variant="soft">
                        <MessageBubbleContent>
                            The release improves streaming, navigation, and recovery states.
                        </MessageBubbleContent>
                    </MessageBubble>
                </MessageContent>
            </Message>
        </MessageGroup>
    );
}



const REASONING = [
    "Reading the request and separating the content model from its presentation.",
    "The activity shell can stay consistent while each event supplies its own compact renderer.",
    "Text remains freeform so partial tokens can update without recreating the surrounding timeline.",
    "As each sentence wraps, the measured stream moves upward through a single transform instead of repeatedly jumping the native scroll position.",
    "Older context stays available above the fold while the newest tokens remain crisp at the bottom edge.",
    "Once the run finishes, the viewport switches from automatic following to ordinary user-controlled scrolling.",
    "Opening the completed disclosure returns to the beginning so the reasoning can be read in order.",
    "The capped viewport follows the latest sentence and preserves the full log after completion.",
].join("\n");

let CHARACTERS_PER_SECOND = 90;
const STREAM_SECONDS = REASONING.length / CHARACTERS_PER_SECOND;

function StreamingTextDemo() {
    const reduce = useReducedMotion() ?? false;
    const [stream, setStream] = useState("");
    const [complete, setComplete] = useState(false);

    useEffect(() => {
        if (reduce) {
            setStream(REASONING);
            setComplete(true);
            return;
        }

        const startedAt = performance.now();
        let frame = 0;
        let completionTimer: number | undefined;

        const streamNextFrame = (now: number) => {
            const cursor = Math.min(
                REASONING.length,
                Math.floor(((now - startedAt) / 1000) * CHARACTERS_PER_SECOND),
            );
            const next = REASONING.slice(0, cursor);
            setStream((current) => (current === next ? current : next));

            if (cursor === REASONING.length) {
                completionTimer = window.setTimeout(() => setComplete(true), 500);
            } else {
                frame = requestAnimationFrame(streamNextFrame);
            }
        };

        frame = requestAnimationFrame(streamNextFrame);
        return () => {
            cancelAnimationFrame(frame);
            if (completionTimer) window.clearTimeout(completionTimer);
        };
    }, [reduce]);

    const items: AgentActivityItem[] = stream
        .split("\n")
        .filter(Boolean)
        .map((content, index) => ({
            id: `reasoning-${index}`,
            type: "text",
            content,
        }));

    return (
        <AgentActivity
            items={items}
            contentType="text"
            status={complete ? "complete" : "working"}
            duration={STREAM_SECONDS}
            defaultOpen={reduce}
            collapseOnComplete={!reduce}
            maxHeight={180}
        />
    );
}

export function AgentActivityTextPreview() {
    const [run, setRun] = useState(0);

    return (
        <div className="relative h-[330px] w-full max-w-lg">
            <StreamingTextDemo key={run} />
            <button
                type="button"
                onClick={() => setRun((current) => current + 1)}
                className="absolute bottom-0 left-0 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
                <RotateCcw className="size-3" />
                Replay
            </button>
        </div>
    );
}


const PIECES = [
    "A streaming response can link directly to ",
    "Motion's React guide",
    " while the rest of the answer continues to arrive.",
    "The same response can preserve useful structure:",
    "Links stay interactive as nearby text streams",
    "Lists keep their spacing and hierarchy",
    "Code remains readable without shifting the response",
    "Set ",
    "aria-busy",
    " while new content is still arriving.",
    'const status = complete ? "ready" : "streaming";',
] as const;

const STARTS = PIECES.map((_, index) =>
    PIECES.slice(0, index).reduce((total, piece) => total + piece.length, 0),
);
const RESPONSE_LENGTH = PIECES.reduce((total, piece) => total + piece.length, 0);
const RESPONSE_MARKDOWN = `A streaming response can link directly to [Motion's React guide](https://motion.dev/docs/react) while the rest of the answer continues to arrive.

The same response can preserve useful structure:

- Links stay interactive as nearby text streams
- Lists keep their spacing and hierarchy
- Code remains readable without shifting the response

Set \`aria-busy\` while new content is still arriving.

\`\`\`tsx
const status = complete ? "ready" : "streaming";
\`\`\``;

CHARACTERS_PER_SECOND = 110;

const RESPONSE_SOURCES: CitationItem[] = [
    {
        id: "motion-react",
        title: "Motion for React",
        domain: "motion.dev",
        url: "https://motion.dev/docs/react",
    },
    // {
    //     id: "aria-busy",
    //     title: "ARIA live regions",
    //     domain: "developer.mozilla.org",
    //     url: "https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-busy",
    // },
    // {
    //     id: "react-rendering",
    //     title: "Rendering elements",
    //     domain: "react.dev",
    //     url: "https://react.dev/learn/conditional-rendering",
    // },
];

function ResponseDemo({ onReplay }: { onReplay: () => void }) {
    const reduce = useReducedMotion() ?? false;
    const [cursor, setCursor] = useState(reduce ? RESPONSE_LENGTH : 0);
    const [complete, setComplete] = useState(reduce);

    const reveal = (index: number) =>
        PIECES[index].slice(0, Math.max(0, cursor - STARTS[index]));
    const started = (index: number) => cursor > STARTS[index];

    useEffect(() => {
        if (reduce) return;

        const startedAt = performance.now();
        let frame = 0;
        let completionTimer: number | undefined;
        const stream = (now: number) => {
            const cursor = Math.min(
                RESPONSE_LENGTH,
                Math.floor(((now - startedAt) / 1000) * CHARACTERS_PER_SECOND),
            );
            setCursor(cursor);
            if (cursor < RESPONSE_LENGTH) frame = requestAnimationFrame(stream);
            else completionTimer = window.setTimeout(() => setComplete(true), 450);
        };

        frame = requestAnimationFrame(stream);
        return () => {
            cancelAnimationFrame(frame);
            if (completionTimer) window.clearTimeout(completionTimer);
        };
    }, [reduce]);

    return (
        <StreamingResponse
            status={complete ? "complete" : "streaming"}
            copyText={RESPONSE_MARKDOWN}
            onRetry={onReplay}
            sources={RESPONSE_SOURCES}
        >
            <p>
                {reveal(0)}
                {started(1) ? (
                    <a
                        href="https://motion.dev/docs/react"
                        target="_blank"
                        rel="noreferrer noopener"
                    >
                        {reveal(1)}
                    </a>
                ) : null}
                {reveal(2)}
            </p>
            {started(3) ? <p>{reveal(3)}</p> : null}
            {started(4) ? (
                <ul>
                    <li>{reveal(4)}</li>
                    {started(5) ? <li>{reveal(5)}</li> : null}
                    {started(6) ? <li>{reveal(6)}</li> : null}
                </ul>
            ) : null}
            {started(7) ? (
                <p>
                    {reveal(7)}
                    {started(8) ? <code>{reveal(8)}</code> : null}
                    {reveal(9)}
                </p>
            ) : null}
            {started(10) ? (
                <pre>
          <code>{reveal(10)}</code>
        </pre>
            ) : null}
            {/*<ToolResultTerminalPreview />*/}
        </StreamingResponse>
    );
}

export function StreamingResponsePreview() {
    const [run, setRun] = useState(0);

    return (
        <div className="relative h-[500px] w-full max-w-xl">
            <ResponseDemo key={run} onReplay={() => setRun((value) => value + 1)} />
            <button
                type="button"
                onClick={() => setRun((value) => value + 1)}
                className="absolute bottom-0 left-0 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
                <RotateCcw className="size-3" />
                Replay
            </button>
        </div>
    );
}




const OUTPUT = [
    "$ bun test tests/a11y.test.tsx",
    "bun test v1.3.14",
    "✓ StreamingResponse complete",
    "✓ ToolApproval pending",
    "✓ Citations expanded",
    "49 pass · 0 fail",
] as const;

// 终端类 tool result 的演示节奏：逐行吐出来，吐完之后再停留一下才从 running 翻成 success。
const TOOL_RESULT_LINES_PER_SECOND = 6;
const TOOL_RESULT_SETTLE_MS = 4500;

/**
 * 驱动 ToolResult 的「正在跑」状态：按固定速率把 lineCount 行输出逐行放出来。
 *
 * 返回 `visible`（当前应显示的行数，直接喂给 `slice(0, visible)`）与 `status`
 * （`running` → 全部行可见后稍作停留再变 `success`）。走 requestAnimationFrame
 * 而不是 setInterval，所以掉帧时不会补出一串时间戳；`prefers-reduced-motion`
 * 下直接给最终态，不播动画。
 */
function useToolResultDemo(lineCount: number): {
    visible: number;
    status: ToolResultStatus;
} {
    const reduce = useReducedMotion() ?? false;
    const [visible, setVisible] = useState(reduce ? lineCount : 0);
    const [complete, setComplete] = useState(reduce);

    useEffect(() => {
        if (reduce) return;

        const startedAt = performance.now();
        let frame = 0;
        let completionTimer: number | undefined;

        const reveal = (now: number) => {
            const next = Math.min(
                lineCount,
                Math.floor(((now - startedAt) / 1000) * TOOL_RESULT_LINES_PER_SECOND),
            );
            setVisible(next);

            if (next < lineCount) {
                frame = requestAnimationFrame(reveal);
            } else {
                completionTimer = window.setTimeout(
                    () => setComplete(true),
                    TOOL_RESULT_SETTLE_MS,
                );
            }
        };

        frame = requestAnimationFrame(reveal);
        return () => {
            cancelAnimationFrame(frame);
            if (completionTimer) window.clearTimeout(completionTimer);
        };
    }, [lineCount, reduce]);

    return { visible, status: complete ? "success" : "running" };
}

function TerminalRun({ onReplay }: { onReplay: () => void }) {
    const { visible, status } = useToolResultDemo(OUTPUT.length);
    const output = OUTPUT.slice(0, visible).join("\n");

    return (
        <ToolResult
            tool="terminal.run"
            title={status === "running" ? "Running accessibility tests" : "Tests passed"}
            kind="terminal"
            status={status}
            meta={status === "success" ? "2.9s" : undefined}
            copyText={output}
            onRetry={onReplay}
            maxHeight={150}
        >
            <ToolResultOutput>{output}</ToolResultOutput>
        </ToolResult>
    );
}

export function ToolResultTerminalPreview() {
    const [run, setRun] = useState(0);
    const replay = () => setRun((value) => value + 1);

    return (
        <div className="relative h-[330px] w-full max-w-lg">
            <TerminalRun key={run} onReplay={replay} />
            <button
                type="button"
                onClick={replay}
                className="absolute bottom-0 left-0 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
                <RotateCcw className="size-3" />
                Replay
            </button>
        </div>
    );
}

export function ChatWindow() {

    return (
        <>
            <AgentActivityTextPreview />
            <StreamingResponsePreview />
            <ToolResultTerminalPreview />
        </>
    )
}