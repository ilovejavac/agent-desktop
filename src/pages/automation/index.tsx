import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/widgets/app-layout';
import {
    AutomationControls,
    AutomationJobResults,
    AutomationJobStatus,
    type AutomationSlot,
    useAutomationSlot,
} from '@/features/automation/index.ts';

const button =
    'rounded-lg border border-border px-3 py-2 text-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';

/** 页面只管理看谁、是否显示；接收和累计始终属于应用级 session。 */
export default function AutomationPage() {
    const { t } = useTranslation();
    const [selected, setSelected] = useState<AutomationSlot>('A');
    const [visible, setVisible] = useState(true);

    return (
        <div className="min-h-full bg-background text-foreground">
            <PageHeader title={t('nav.automation')} />
            <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 md:p-8">
                <header className="space-y-2">
                    <p className="text-xs font-medium tracking-widest text-muted-foreground">AUTOMATION / 普通 TASK + 应用级 STORE</p>
                    <h1 className="text-2xl font-semibold tracking-tight">后台继续，页面随时切换</h1>
                    <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
                        启动两个独立任务， 切换查看或暂时隐藏结果。事件持续写入 Renderer 的应用级 store，页面只负责展示。
                    </p>
                </header>

                <section className="space-y-3" aria-label="启动独立任务">
                    <div className="flex items-baseline justify-between gap-3">
                        <h2 className="text-sm font-semibold">1. 启动任务</h2>
                        <span className="text-xs text-muted-foreground">确定性模拟数据 · 不连接模型</span>
                    </div>
                    <div className="grid gap-4 lg:grid-cols-2">
                        <AutomationControls slot="A" />
                        <AutomationControls slot="B" />
                    </div>
                </section>

                <section className="overflow-hidden rounded-xl border border-border" aria-label="任务结果观察区">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/20 p-4">
                        <div className="space-y-2">
                            <h2 className="text-sm font-semibold">2. 观察累计内容</h2>
                            <div className="flex gap-2" aria-label="选择任务">
                                {(['A', 'B'] as const).map((slot) => (
                                    <button
                                        type="button"
                                        key={slot}
                                        className={`${button} ${selected === slot ? 'bg-foreground text-background hover:bg-foreground/90' : ''}`}
                                        aria-pressed={selected === slot}
                                        data-select={slot}
                                        onClick={() => setSelected(slot)}>
                                        查看 {slot}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <button
                            type="button"
                            className={button}
                            data-toggle-results
                            aria-expanded={visible}
                            aria-controls="automation-result-view"
                            onClick={() => setVisible((value) => !value)}>
                            {visible ? '隐藏结果视图' : '重新显示结果'}
                        </button>
                    </div>
                    <div id="automation-result-view" className="flex min-h-[240px] flex-col gap-4 p-4">
                        {visible ? (
                            <SelectedJob slot={selected} />
                        ) : (
                            <div className="m-auto max-w-md space-y-3 text-center">
                                <p className="font-medium">结果组件已卸载，任务继续运行</p>
                                <p className="text-sm leading-6 text-muted-foreground">
                                    等几秒再显示结果，查看期间累计的内容。这里保留的是应用级 store，重新显示时直接读取这份本地数据。
                                </p>
                            </div>
                        )}
                    </div>
                </section>
            </div>
        </div>
    );
}

function SelectedJob({ slot }: { slot: AutomationSlot }) {
    const view = useAutomationSlot(slot);
    if (!view.id)
        return (
            <div className="m-auto space-y-2 text-center">
                <p className="text-sm font-medium">任务 {slot} 还没有内容</p>
                <p className="text-xs text-muted-foreground">点击上方“开始 {slot}”，观察每条事件如何进入累计列表。</p>
            </div>
        );
    return (
        <>
            <AutomationJobStatus key={`status-${view.id}`} id={view.id} />
            <AutomationJobResults key={view.id} id={view.id} />
        </>
    );
}
