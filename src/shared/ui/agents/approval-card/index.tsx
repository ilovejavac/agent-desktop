// beUI registry · registry:components/agents/approval-card/index.tsx · https://beui.dev/r/registry.json
// 本文件由 `bun run beui:install` 生成，不要手改（`bun run beui:check` 会报本地改动）。
// 相对上游的改写：
//   - 去掉 Next.js 专用的 "use client" 指令（Rollup 会为它发 "Module level directives" 警告）
//   - import 补显式 .ts/.tsx 后缀，并把 @/components/** 改写到本仓库的 src/shared/ui/**
//   - 去掉上游首行的 `// beui.dev/...` 注释：同一个文件在不同 item 里就那一行不同，留着会让「生成了什么」取决于本次装了哪些 item（实测 --check 会误报 177 个文件被手改）
import type { TFunction } from 'i18next';
import { ArrowLeft, ArrowRight, Check, CircleHelp, LoaderCircle, MessageSquareText, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AgentDisclosure } from '@/shared/ui/agents/agent-disclosure.tsx';
import { ActionSwapRollText } from '@/shared/ui/motion/action-swap-roll.tsx';
import { Button } from '@/shared/ui/motion/button/index.tsx';
import { Checkbox } from '@/shared/ui/motion/checkbox.tsx';
import { Input } from '@/shared/ui/motion/input.tsx';
import { RadioGroup, RadioGroupItem } from '@/shared/ui/motion/radio.tsx';
import { EASE_OUT, SPRING_SWAP } from '@/lib/ease.ts';
import { cn } from '@/lib/utils.ts';
import type {
    ApprovalCardAnswer,
    ApprovalCardAnswers,
    ApprovalCardProps,
    ApprovalCardQuestion,
    ApprovalCardStatus
} from '@/shared/ui/agents/approval-card/types.ts';

export type {
    ApprovalCardAnswer,
    ApprovalCardAnswers,
    ApprovalCardOption,
    ApprovalCardProps,
    ApprovalCardQuestion,
    ApprovalCardStatus,
} from '@/shared/ui/agents/approval-card/types.ts';

const EMPTY_ANSWER: ApprovalCardAnswer = { selected: [], custom: '' };

function getStatusLabel(status: ApprovalCardStatus, t: TFunction) {
    if (status === 'submitting') return t('beui.approvalCard.status.submitting');
    if (status === 'approved') return t('beui.approvalCard.status.approved');
    if (status === 'rejected') return t('beui.approvalCard.status.rejected');
    if (status === 'changes-requested') {
        return t('beui.approvalCard.status.changesRequested');
    }
    if (status === 'answered') return t('beui.approvalCard.status.answered');
    return t('beui.approvalCard.status.pending');
}

function getStatusClass(status: ApprovalCardStatus) {
    if (status === 'approved' || status === 'answered') {
        return 'text-emerald-600 dark:text-emerald-400';
    }
    if (status === 'rejected') return 'text-rose-600 dark:text-rose-400';
    if (status === 'changes-requested') {
        return 'text-amber-600 dark:text-amber-400';
    }
    return 'text-muted-foreground';
}

function getStatusBadgeClass(status: ApprovalCardStatus) {
    if (status === 'pending' || status === 'changes-requested') {
        return 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400';
    }
    if (status === 'submitting') {
        return 'border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400';
    }
    if (status === 'approved' || status === 'answered') {
        return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400';
    }
    return 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400';
}

function isAnswered(answer: ApprovalCardAnswer) {
    return answer.selected.length > 0 || Boolean(answer.custom?.trim());
}

function QuestionOptions({
    question,
    answer,
    disabled,
    onChange,
    onSingleSelect,
}: {
    question: ApprovalCardQuestion;
    answer: ApprovalCardAnswer;
    disabled: boolean;
    onChange: (answer: ApprovalCardAnswer) => void;
    onSingleSelect?: () => void;
}) {
    const { t } = useTranslation();
    const custom = answer.custom ?? '';

    return (
        <div className="mt-3">
            {question.options?.length ? (
                question.multiple ? (
                    <div className="grid gap-0.5">
                        {question.options.map((option) => (
                            <Checkbox
                                key={option.value}
                                checked={answer.selected.includes(option.value)}
                                disabled={disabled || option.disabled}
                                label={option.label}
                                onCheckedChange={(checked) =>
                                    onChange({
                                        ...answer,
                                        selected: checked
                                            ? [...answer.selected, option.value]
                                            : answer.selected.filter((value) => value !== option.value),
                                    })
                                }
                                className="min-h-9 rounded-lg px-1.5 py-1"
                            />
                        ))}
                    </div>
                ) : (
                    <RadioGroup
                        value={answer.selected[0] ?? ''}
                        onValueChange={(value) => {
                            onChange({ selected: [value], custom: '' });
                            onSingleSelect?.();
                        }}
                        className="gap-0.5">
                        {question.options.map((option) => (
                            <RadioGroupItem
                                key={option.value}
                                value={option.value}
                                label={option.label}
                                disabled={disabled || option.disabled}
                                className="min-h-9 rounded-lg px-1.5 py-1"
                            />
                        ))}
                    </RadioGroup>
                )
            ) : null}

            {question.allowCustom ? (
                <Input
                    value={custom}
                    disabled={disabled}
                    placeholder={question.customPlaceholder ?? t('beui.approvalCard.placeholder')}
                    onChange={(value) =>
                        onChange({
                            selected: question.multiple ? answer.selected : [],
                            custom: value,
                        })
                    }
                    className={cn('p-0.5', question.options?.length && 'mt-1.5')}
                    classNames={{
                        field: 'h-10 rounded-xl border-0 bg-background/70 focus-within:bg-background',
                        input: 'px-3 text-sm',
                    }}
                />
            ) : null}
        </div>
    );
}

function ProgressDots({ current, ids }: { current: number; ids: string[] }) {
    const { t } = useTranslation();

    return (
        <span className="flex gap-1.5">
            <span className="sr-only">
                {t('beui.approvalCard.questionProgress', {
                    current: current + 1,
                    total: ids.length,
                })}
            </span>
            {ids.map((id, index) => (
                <motion.span
                    key={id}
                    aria-hidden="true"
                    initial={{
                        scale: index === current ? 1 : 0.75,
                        opacity: index <= current ? 1 : 0.35,
                    }}
                    animate={{
                        scale: index === current ? 1 : 0.75,
                        opacity: index <= current ? 1 : 0.35,
                    }}
                    transition={SPRING_SWAP}
                    className="size-1.5 rounded-full bg-foreground"
                />
            ))}
        </span>
    );
}

export function ApprovalCard({
    title,
    description,
    children,
    questions = [],
    status = 'pending',
    answers,
    defaultAnswers = {},
    onAnswersChange,
    step,
    defaultStep = 0,
    onStepChange,
    onSubmit,
    onApprove,
    onReject,
    onRequestChanges,
    onDismiss,
    approveLabel,
    submitLabel,
    result,
    className,
}: ApprovalCardProps) {
    const { t } = useTranslation();
    const reduce = useReducedMotion() ?? false;
    const [internalAnswers, setInternalAnswers] = useState<ApprovalCardAnswers>(defaultAnswers);
    const [internalStep, setInternalStep] = useState(defaultStep);
    const autoAdvanceTimer = useRef<number | undefined>(undefined);
    const currentAnswers = answers ?? internalAnswers;
    const currentStep = Math.min(Math.max(0, step ?? internalStep), Math.max(0, questions.length - 1));
    const question = questions[currentStep];
    const questionMode = questions.length > 0;
    const multipleQuestions = questions.length > 1;
    const pending = status === 'pending';
    const busy = status === 'submitting';
    const interactive = pending || busy;
    const currentAnswer = question ? (currentAnswers[question.id] ?? EMPTY_ANSWER) : EMPTY_ANSWER;
    const displayTitle = question?.title ?? title ?? t('beui.approvalCard.title');
    const titleKey = question?.id ?? String(status);
    const statusLabel = getStatusLabel(status, t);

    const clearAutoAdvance = useCallback(() => {
        if (autoAdvanceTimer.current === undefined) return;
        window.clearTimeout(autoAdvanceTimer.current);
        autoAdvanceTimer.current = undefined;
    }, []);

    useEffect(() => clearAutoAdvance, [clearAutoAdvance]);

    const setAnswers = useCallback(
        (next: ApprovalCardAnswers) => {
            if (answers === undefined) setInternalAnswers(next);
            onAnswersChange?.(next);
        },
        [answers, onAnswersChange],
    );

    const setStep = (next: number) => {
        clearAutoAdvance();
        if (step === undefined) setInternalStep(next);
        onStepChange?.(next);
    };

    const updateCurrentAnswer = (next: ApprovalCardAnswer) => {
        if (!question) return;
        setAnswers({ ...currentAnswers, [question.id]: next });
    };

    const continueQuestion = () => {
        if (currentStep < questions.length - 1) {
            setStep(currentStep + 1);
            return;
        }
        onSubmit?.(currentAnswers);
    };

    const queueAutoAdvance = () => {
        if (!question || question.multiple || question.autoAdvance === false || currentStep >= questions.length - 1 || busy) {
            return;
        }

        clearAutoAdvance();
        autoAdvanceTimer.current = window.setTimeout(() => {
            setStep(currentStep + 1);
        }, 240);
    };

    return (
        <div data-state={status} aria-busy={busy} className={cn('w-full overflow-hidden rounded-2xl bg-muted p-4 text-sm', className)}>
            <div className="flex items-start gap-3">
                <span
                    aria-hidden="true"
                    className={cn('grid size-5 shrink-0 place-items-center text-muted-foreground', getStatusClass(status))}>
                    {busy ? (
                        <LoaderCircle className={cn('size-4', !reduce && 'animate-spin')} />
                    ) : interactive ? (
                        questionMode ? (
                            <CircleHelp className="size-4" />
                        ) : (
                            <MessageSquareText className="size-4" />
                        )
                    ) : status === 'rejected' ? (
                        <X className="size-4" />
                    ) : (
                        <Check className="size-4" />
                    )}
                </span>

                <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-start gap-3">
                        <h3 className="min-w-0 flex-1 text-base font-medium leading-5 text-foreground">
                            <ActionSwapRollText value={titleKey}>{displayTitle}</ActionSwapRollText>
                        </h3>
                        {questionMode && interactive ? (
                            multipleQuestions ? (
                                <span className="shrink-0 text-xs tabular-nums text-muted-foreground/65">
                                    {currentStep + 1}/{questions.length}
                                </span>
                            ) : null
                        ) : (
                            <span
                                className={cn(
                                    'shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                                    getStatusBadgeClass(status),
                                )}>
                                {statusLabel}
                            </span>
                        )}
                        {onDismiss ? (
                            <button
                                type="button"
                                aria-label={t('beui.approvalCard.dismiss')}
                                onClick={onDismiss}
                                className="grid size-5 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                                <X className="size-4" />
                            </button>
                        ) : null}
                    </div>

                    <AgentDisclosure open={interactive}>
                        {questionMode && question ? (
                            <AnimatePresence initial={false} mode="wait">
                                <motion.div
                                    key={question.id}
                                    initial={reduce ? { opacity: 1 } : { opacity: 0, x: 8 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={reduce ? { opacity: 0 } : { opacity: 0, x: -6 }}
                                    transition={{ duration: reduce ? 0 : 0.2, ease: EASE_OUT }}>
                                    {question.description ? (
                                        <p className="mt-1 leading-5 text-muted-foreground">{question.description}</p>
                                    ) : null}
                                    <QuestionOptions
                                        question={question}
                                        answer={currentAnswer}
                                        disabled={busy}
                                        onChange={updateCurrentAnswer}
                                        onSingleSelect={queueAutoAdvance}
                                    />
                                </motion.div>
                            </AnimatePresence>
                        ) : (
                            <div>
                                {description ? <p className="mt-1 leading-5 text-muted-foreground">{description}</p> : null}
                                {children ? <div className="mt-3">{children}</div> : null}
                            </div>
                        )}

                        {questionMode ? (
                            <div className="mt-4 flex items-center gap-3">
                                {multipleQuestions ? (
                                    <>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            aria-label={t('beui.approvalCard.previousQuestion')}
                                            disabled={busy || currentStep === 0}
                                            onClick={() => setStep(currentStep - 1)}
                                            className="rounded-full">
                                            <ArrowLeft className="size-4" />
                                        </Button>
                                        <ProgressDots current={currentStep} ids={questions.map((item) => item.id)} />
                                    </>
                                ) : null}
                                <Button
                                    size={currentStep === questions.length - 1 ? 'sm' : 'icon'}
                                    aria-label={
                                        currentStep === questions.length - 1
                                            ? t('beui.approvalCard.submit')
                                            : t('beui.approvalCard.nextQuestion')
                                    }
                                    disabled={busy || !isAnswered(currentAnswer)}
                                    onClick={continueQuestion}
                                    className="ml-auto rounded-full">
                                    {busy ? (
                                        <LoaderCircle className={cn('size-4', !reduce && 'animate-spin')} />
                                    ) : currentStep === questions.length - 1 ? (
                                        <>
                                            {submitLabel ?? t('beui.approvalCard.submit')}
                                            <ArrowRight className="size-3.5" />
                                        </>
                                    ) : (
                                        <ArrowRight className="size-4" />
                                    )}
                                </Button>
                            </div>
                        ) : (
                            <div className="mt-4 flex flex-wrap items-center gap-2">
                                <Button size="sm" disabled={busy} onClick={onApprove} className="rounded-full">
                                    {approveLabel ?? t('beui.approvalCard.approve')}
                                </Button>
                                {onRequestChanges ? (
                                    <Button
                                        variant="secondary"
                                        size="sm"
                                        disabled={busy}
                                        onClick={onRequestChanges}
                                        className="rounded-full">
                                        Request changes
                                    </Button>
                                ) : null}
                                {onReject ? (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        disabled={busy}
                                        onClick={onReject}
                                        className="rounded-full text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400">
                                        Reject
                                    </Button>
                                ) : null}
                            </div>
                        )}
                    </AgentDisclosure>

                    {!interactive ? <p className="mt-1 text-sm text-muted-foreground">{result ?? statusLabel}</p> : null}
                </div>
            </div>
        </div>
    );
}
