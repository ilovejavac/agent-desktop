import { Bot, Check, LoaderCircle, Plus, RefreshCw, SlidersHorizontal, Star, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TurnProtocol } from '@centlu/agent-core';
import type {
    DiscoveredModel,
    ModelCatalog,
    ModelProfileInput,
    ModelProfileView,
    ThinkingLevel,
} from '~/service/model/model.model.ts';
import { desktop } from '@/shared/lib/ipc.ts';
import { Button } from '@/shared/ui/motion/button/base.tsx';
import { ThinkingLevelLabel } from '@/shared/ui/agents/thinking-level-label.tsx';
import { Input, type InputProps } from '@/shared/ui/motion/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/shared/ui/motion/select.tsx';
import { RangeSlider } from '@/shared/ui/motion/range-slider.tsx';
import { ContextWindowSlider } from './context-window-slider.tsx';

type ModelDraft = Omit<ModelProfileInput, 'apiKey'> & { apiKey: string };

const contextWindowPresets = [128_000, 200_000, 256_000, 400_000, 512_000, 1_000_000];
const contextWindowFloor = 128_000;
const contextWindowMagnetRadius = 8_000;

const maxOutputLadder = [4_096, 8_192, 16_384, 32_768, 65_536, 131_072];

function formatMaxTokens(value: number) {
    if (value <= 0) return String(value);
    if (value >= 1_000_000 && value % 1_000_000 === 0) return `${value / 1_000_000}M`;
    // Prefer the decimal reading (128000 → 128K) so a round value never shows as 125K.
    if (value % 1_000 === 0) return `${value / 1_000}K`;
    if (value % 1_024 === 0) return `${value / 1_024}K`;
    if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
    return String(value);
}

/** Fixed max-output points derived from the context window: standard rungs that
 * still leave room for the input. Never offers more output than the model can carry. */
function maxOutputPresets(contextWindow: number) {
    const ceiling = Math.max(1, contextWindow);
    const values = maxOutputLadder.filter((preset) => preset <= ceiling);
    // Below the smallest rung, fall back to the context window itself so the
    // control never ends up with no selectable point.
    return values.length > 0 ? values : [Math.min(ceiling, maxOutputLadder[0])];
}

/** Snap a saved value onto the nearest fixed point so the readout and the slider
 * thumb can never disagree (a stale 384K normalises to the 128K rung). */
function snapMaxOutput(value: number, contextWindow: number) {
    const presets = maxOutputPresets(contextWindow);
    return presets.reduce((nearest, preset) => (Math.abs(preset - value) < Math.abs(nearest - value) ? preset : nearest), presets[0]);
}

const protocols: TurnProtocol[] = [
    'openai-responses',
    'openai-completions',
    'anthropic-messages',
    'google-generative-ai',
    'azure-openai-responses',
];

const thinkingLevels: ThinkingLevel[] = ['none', 'low', 'medium', 'high', 'xHigh', 'max', 'ultra'];
const thinkingKeys: Record<ThinkingLevel, string> = {
    none: 'thinkingNone',
    low: 'thinkingLow',
    medium: 'thinkingMedium',
    high: 'thinkingHigh',
    xHigh: 'thinkingExtraHigh',
    max: 'thinkingMax',
    ultra: 'thinkingUltra',
};

function makeDraft(profile: ModelProfileView, apiKey = ''): ModelDraft {
    return {
        modelId: profile.modelId,
        name: profile.name,
        protocol: profile.protocol,
        baseurl: profile.baseurl,
        model: profile.model,
        contextWindow: profile.contextWindow,
        contextWindowLimit: profile.contextWindowLimit ?? profile.contextWindow,
        maxTokens: snapMaxOutput(profile.maxTokens, profile.contextWindow),
        thinkingLevel: profile.thinkingLevel,
        thinkingLevels: profile.thinkingLevels,
        input: profile.input,
        reasoning: profile.reasoning,
        cwd: profile.cwd,
        apiKey,
    };
}

function makeNewDraft(source?: ModelProfileView, defaultCwd?: string): ModelDraft {
    return {
        modelId: `model-${Date.now()}`,
        name: '',
        protocol: source?.protocol ?? 'openai-responses',
        baseurl: source?.baseurl ?? '',
        model: '',
        contextWindow: source?.contextWindow ?? 128000,
        contextWindowLimit: source?.contextWindowLimit ?? source?.contextWindow ?? 128000,
        maxTokens: snapMaxOutput(Math.min(source?.maxTokens ?? 8192, source?.contextWindow ?? 128000), source?.contextWindow ?? 128000),
        thinkingLevel: source?.thinkingLevel ?? 'high',
        thinkingLevels: source?.thinkingLevels,
        cwd: source?.cwd ?? defaultCwd ?? '',
        apiKey: '',
    };
}

function formatContextWindow(value: number) {
    return value === 1_000_000 ? '1M' : `${Math.round(value / 1_000)}K`;
}

function magnetizeContextWindow(value: number, max: number) {
    const presets = contextWindowPresets.filter((preset) => preset <= max);
    if (presets.length === 0) return Math.min(value, max);
    const nearest = presets.reduce((closest, preset) =>
        Math.abs(preset - value) < Math.abs(closest - value) ? preset : closest,
    );
    return Math.min(max, Math.abs(nearest - value) <= contextWindowMagnetRadius ? nearest : value);
}

export function ModelSettings() {
    const { t } = useTranslation();
    const [catalog, setCatalog] = useState<ModelCatalog>();
    const [draft, setDraft] = useState<ModelDraft>();
    const [activeId, setActiveId] = useState<string>();
    const [newProfile, setNewProfile] = useState(false);
    const [keyEdited, setKeyEdited] = useState(false);
    const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModel[]>([]);
    const [discovering, setDiscovering] = useState(false);
    const [discoveryError, setDiscoveryError] = useState<string>();
    const [saved, setSaved] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string>();

    useEffect(() => {
        let active = true;
        void desktop.model
            .catalog()
            .then((next) => {
                if (!active) return;
                setCatalog(next);
                const defaultProfile = next.profiles.find((profile) => profile.isDefault) ?? next.profiles[0];
                setActiveId(defaultProfile?.modelId);
                if (defaultProfile) setDraft(makeDraft(defaultProfile));
            })
            .catch((cause) => {
                if (active) setError(cause instanceof Error ? cause.message : String(cause));
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    function selectProfile(profile: ModelProfileView) {
        setActiveId(profile.modelId);
        setDraft(makeDraft(profile));
        setNewProfile(false);
        setKeyEdited(false);
        setDiscoveredModels([]);
        setDiscoveryError(undefined);
        setSaved(false);
        setError(undefined);
    }

    function startNewProfile() {
        const source = catalog?.profiles.find((profile) => profile.isDefault) ?? catalog?.profiles[0];
        const next = makeNewDraft(source, catalog?.defaultCwd);
        setDraft(next);
        setActiveId(next.modelId);
        setNewProfile(true);
        setKeyEdited(false);
        setDiscoveredModels([]);
        setDiscoveryError(undefined);
        setSaved(false);
        setError(undefined);
    }

    async function save() {
        if (!draft) return;
        setSaving(true);
        setError(undefined);
        try {
            const { apiKey, ...profile } = draft;
            const next = await desktop.model.save({ ...profile, apiKey: keyEdited ? apiKey : undefined });
            const saved = next.profiles.find(({ modelId }) => modelId === draft.modelId);
            setCatalog(next);
            if (saved) {
                setActiveId(saved.modelId);
                setDraft(makeDraft(saved));
            }
            setNewProfile(false);
            setKeyEdited(false);
            setSaved(true);
        } catch (cause) {
            setError(t('common.modelSaveError', { error: cause instanceof Error ? cause.message : String(cause) }));
        } finally {
            setSaving(false);
        }
    }

    async function setDefault(modelId: string) {
        try {
            setCatalog(await desktop.model.setDefault(modelId));
            setError(undefined);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
        }
    }

    async function remove(profile: ModelProfileView) {
        if (!window.confirm(t('common.removeModelConfirm', { name: profile.name }))) return;
        try {
            const next = await desktop.model.remove(profile.modelId);
            setCatalog(next);
            if (activeId === profile.modelId) {
                const nextProfile = next.profiles[0];
                setActiveId(nextProfile?.modelId);
                setDraft(nextProfile ? makeDraft(nextProfile) : undefined);
                setNewProfile(false);
                setKeyEdited(false);
            }
            setError(undefined);
        } catch (cause) {
            setError(t('common.modelDeleteError', { error: cause instanceof Error ? cause.message : String(cause) }));
        }
    }

    async function discover() {
        if (!draft) return;
        setDiscovering(true);
        setDiscoveryError(undefined);
        try {
            const models = await desktop.model.discover({
                modelId: newProfile ? undefined : activeId,
                protocol: draft.protocol,
                baseurl: draft.baseurl,
                apiKey: keyEdited ? draft.apiKey : undefined,
            });
            setDiscoveredModels(models);
            const currentModel = models.find(({ id }) => id === draft.model);
            if (currentModel) applyDiscoveredModel(currentModel);
            else if (models.length === 1 && models[0]) applyDiscoveredModel(models[0]);
            if (models.length === 0) setDiscoveryError(t('common.noDiscoveredModels'));
        } catch (cause) {
            const message = cause instanceof Error ? cause.message : String(cause);
            const status = message.match(/^MODEL_DISCOVERY_HTTP_(\d{3})$/)?.[1];
            setDiscoveryError(
                status ? t('common.modelDiscoveryHttpError', { status }) : t('common.modelDiscoveryError', { error: message }),
            );
        } finally {
            setDiscovering(false);
        }
    }

    function applyDiscoveredModel(model: DiscoveredModel) {
        setSaved(false);
        setDraft((current) => {
            if (!current) return current;
            const contextWindowLimit = model.contextWindow ?? current.contextWindowLimit ?? current.contextWindow;
            const contextWindow = current.model === model.id
                ? Math.min(current.contextWindow, contextWindowLimit)
                : contextWindowLimit;
            const thinkingLevel = model.thinkingLevels?.includes(current.thinkingLevel)
                ? current.thinkingLevel
                : (model.thinkingLevels?.[0] ?? current.thinkingLevel);
            const sameModel = current.model === model.id;
            return {
                ...current,
                model: model.id,
                contextWindow,
                contextWindowLimit,
                maxTokens: snapMaxOutput(Math.min(model.maxTokens ?? current.maxTokens, contextWindow), contextWindow),
                thinkingLevel,
                thinkingLevels: model.thinkingLevels,
                input: model.input ?? (sameModel ? current.input : undefined),
                reasoning: model.reasoning ?? (sameModel ? current.reasoning : undefined),
            };
        });
    }

    const selectedProfile = catalog?.profiles.find(({ modelId }) => modelId === activeId);
    const availableThinkingLevels = draft?.thinkingLevels?.length ? draft.thinkingLevels : thinkingLevels;
    const discoveredContextLimit = discoveredModels.find(({ id }) => id === draft?.model)?.contextWindow;
    const contextWindowLimit =
        discoveredContextLimit ??
        draft?.contextWindowLimit ??
        draft?.contextWindow ??
        1;
    const maxOutputValues = maxOutputPresets(draft?.contextWindow ?? 0);
    const maxOutputValue = snapMaxOutput(draft?.maxTokens ?? 0, draft?.contextWindow ?? 0);
    const maxOutputIndex = Math.max(0, maxOutputValues.indexOf(maxOutputValue));
    const update = <K extends keyof ModelDraft>(key: K, value: ModelDraft[K]) => {
        setSaved(false);
        if (key === 'protocol' || key === 'baseurl' || key === 'apiKey') {
            setDiscoveredModels([]);
            setDiscoveryError(undefined);
        }
        setDraft((current) => {
            if (!current) return current;
            const next = { ...current, [key]: value };
            if (key === 'model') {
                next.thinkingLevels = undefined;
                next.contextWindowLimit = undefined;
                next.input = undefined;
                next.reasoning = undefined;
            }
            return next;
        });
    };
    const updateContextWindow = (contextWindow: number) => {
        const nextContextWindow = magnetizeContextWindow(contextWindow, contextWindowLimit);
        setSaved(false);
        setDraft((current) =>
            current
                ? {
                      ...current,
                      contextWindow: nextContextWindow,
                      maxTokens: snapMaxOutput(Math.min(current.maxTokens, nextContextWindow), nextContextWindow),
                  }
                : current,
        );
    };

    return (
        <section className="mx-1 mt-8 border-t border-border pt-6">
            <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl border border-[#e3e5e7] bg-[#f8f9fa] text-[#5f6368]">
                        <Bot aria-hidden="true" className="size-5" />
                    </span>
                    <div className="min-w-0">
                        <h2 className="text-base font-600 text-foreground">{t('common.aiModels')}</h2>
                        <p className="mt-1 max-w-2xl text-sm leading-5 text-muted-foreground">{t('common.aiModelsDetail')}</p>
                    </div>
                </div>
                <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={startNewProfile}
                    className="h-9 shrink-0 rounded-lg border-[#dadce0] px-3 text-sm shadow-sm hover:bg-[#f8f9fa]">
                    <Plus className="size-4" aria-hidden="true" />
                    {t('common.addModel')}
                </Button>
            </header>

            {loading ? <p className="mt-5 text-sm text-muted-foreground">{t('common.loading')}</p> : null}
            {!loading && error && !catalog ? (
                <p className="mt-4 text-sm text-destructive" role="alert">
                    {t('common.modelLoadError')}: {error}
                </p>
            ) : null}
            {!loading && catalog && catalog.profiles.length === 0 ? (
                <p className="mt-5 text-sm text-muted-foreground">{t('common.noModels')}</p>
            ) : null}

            {catalog && draft ? (
                <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-8">
                    <nav
                        aria-label={t('common.aiModels')}
                        className="flex min-w-0 flex-col gap-1 border-b border-border pb-4 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6">
                        {catalog.profiles.map((profile) => (
                            <div key={profile.modelId} className="flex min-w-0 items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => selectProfile(profile)}
                                    aria-current={activeId === profile.modelId ? 'true' : undefined}
                                    className={`min-w-0 flex-1 rounded-lg px-3 py-2.5 text-left transition-colors ${activeId === profile.modelId ? 'bg-[#f1f3f4]' : 'hover:bg-[#f8f9fa]'}`}>
                                    <span className="flex min-w-0 items-center gap-2">
                                        <span className="truncate text-sm font-500 text-foreground">{profile.name}</span>
                                        {profile.isDefault ? (
                                            <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-600 text-muted-foreground">
                                                {t('common.defaultModel')}
                                            </span>
                                        ) : null}
                                    </span>
                                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                                        {profile.model || profile.modelId}
                                    </span>
                                </button>
                                {!profile.isDefault ? (
                                    <button
                                        type="button"
                                        onClick={() => void setDefault(profile.modelId)}
                                        aria-label={`${t('common.makeDefault')}: ${profile.name}`}
                                        title={t('common.makeDefault')}
                                        className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-[#f1f3f4] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20">
                                        <Star className="size-4" aria-hidden="true" />
                                    </button>
                                ) : null}
                            </div>
                        ))}
                        {newProfile ? (
                            <div className="rounded-lg bg-[#f1f3f4] px-3 py-2.5 text-sm font-500 text-foreground">
                                {draft.name || draft.modelId}
                            </div>
                        ) : null}
                    </nav>

                    <form
                        className="min-w-0 space-y-7"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void save();
                        }}>
                        <section className="space-y-3.5">
                            <header>
                                <h3 className="text-sm font-600 text-foreground">{t('common.modelConnection')}</h3>
                                <p className="mt-1 text-xs leading-5 text-muted-foreground">{t('common.modelConnectionDetail')}</p>
                            </header>
                            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
                                <Field label={t('common.modelName')} className="sm:col-span-2">
                                    <ProfileInput
                                        aria-label={t('common.modelName')}
                                        value={draft.name}
                                        onChange={(value) => update('name', value)}
                                        maxLength={100}
                                        required
                                    />
                                </Field>
                                <Field label={t('common.protocol')}>
                                    <Select
                                        value={draft.protocol}
                                        onValueChange={(value) => update('protocol', value as TurnProtocol)}>
                                        <SelectTrigger className="h-10 w-full rounded-xl border-[#dadce0] bg-white px-3 py-0 text-sm shadow-sm hover:border-[#dadce0] hover:bg-[#f8f9fa] focus-visible:ring-2 focus-visible:ring-foreground/15">
                                            <span className="sr-only">{t('common.protocol')}: </span>
                                            <span className="min-w-0 truncate">{draft.protocol}</span>
                                        </SelectTrigger>
                                        <SelectContent className="shadow-lg">
                                            {protocols.map((protocol) => (
                                                <SelectItem key={protocol} value={protocol}>
                                                    {protocol}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </Field>
                                <Field label={t('common.apiUrl')}>
                                    <ProfileInput
                                        aria-label={t('common.apiUrl')}
                                        type="url"
                                        value={draft.baseurl}
                                        onChange={(value) => update('baseurl', value)}
                                        placeholder="https://api.example.com/v1"
                                    />
                                </Field>
                                <Field
                                    label={t('common.apiKey')}
                                    detail={
                                        selectedProfile?.apiKeyConfigured ? t('common.apiKeyConfigured') : t('common.apiKeyNotConfigured')
                                    }
                                    className="sm:col-span-2">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <ProfileInput
                                            className="min-w-0 flex-1"
                                            aria-label={t('common.apiKey')}
                                            type="password"
                                            autoComplete="new-password"
                                            value={draft.apiKey}
                                            onChange={(value) => {
                                                update('apiKey', value);
                                                setKeyEdited(true);
                                            }}
                                            placeholder={selectedProfile?.apiKeyConfigured ? t('common.apiKeyPlaceholder') : ''}
                                        />
                                        {selectedProfile?.apiKeyConfigured && !keyEdited ? (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                type="button"
                                                onClick={() => {
                                                    update('apiKey', '');
                                                    setKeyEdited(true);
                                                }}
                                                className="h-10 shrink-0 rounded-lg border-[#dadce0] px-3 text-xs hover:bg-[#f8f9fa]">
                                                {t('common.clearApiKey')}
                                            </Button>
                                        ) : null}
                                    </div>
                                </Field>
                                <Field label={t('common.modelIdentifier')} className="sm:col-span-2">
                                    <ProfileInput
                                        aria-label={t('common.modelIdentifier')}
                                        value={draft.model}
                                        onChange={(value) => update('model', value)}
                                        maxLength={200}
                                        required
                                    />
                                </Field>
                                {discoveredModels.length > 1 ? (
                                    <div className="sm:col-span-2">
                                        <div className="mb-1.5 flex min-h-4 items-center justify-between gap-2 text-xs font-600 text-[#3c4043]">
                                            <span>{t('common.discoveredModels')}</span>
                                            <span
                                                className="shrink-0 text-[11px] font-400 text-muted-foreground"
                                                role="status"
                                                aria-live="polite">
                                                {t('common.discoveredModelsCount', { count: discoveredModels.length })}
                                            </span>
                                        </div>
                                        <div
                                            role="radiogroup"
                                            aria-label={t('common.discoveredModels')}
                                            className="flex max-h-40 flex-wrap gap-2 overflow-y-auto rounded-xl border border-[#e3e5e7] bg-[#f8f9fa] p-2">
                                            {discoveredModels.map((model) => {
                                                const selected = model.id === draft.model;
                                                return (
                                                    <button
                                                        key={model.id}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={selected}
                                                        title={model.id}
                                                        disabled={saving || discovering}
                                                        onClick={() => {
                                                            if (!selected) applyDiscoveredModel(model);
                                                        }}
                                                        className={`inline-flex h-8 min-w-0 max-w-[240px] items-center gap-1.5 rounded-full border px-3 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50 ${
                                                            selected
                                                                ? 'border-primary bg-primary text-primary-foreground'
                                                                : 'border-[#dadce0] bg-white text-foreground hover:bg-[#f1f3f4]'
                                                        }`}>
                                                        {selected ? <Check aria-hidden="true" className="size-3.5 shrink-0" /> : null}
                                                        <span className="min-w-0 truncate">{model.name}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : null}
                                <div className="flex min-w-0 flex-wrap items-center gap-2 sm:col-span-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        type="button"
                                        onClick={() => void discover()}
                                        disabled={
                                            discovering || saving || !draft.baseurl || (!draft.apiKey && !selectedProfile?.apiKeyConfigured)
                                        }
                                        className="h-10 shrink-0 rounded-xl border-[#dadce0] px-3 text-sm shadow-sm hover:bg-[#f8f9fa]">
                                        {discovering ? (
                                            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                                        ) : (
                                            <RefreshCw aria-hidden="true" className="size-4" />
                                        )}
                                        {discovering ? t('common.discoveringModels') : t('common.discoverModels')}
                                    </Button>
                                    {discoveryError ? (
                                        <p className="basis-full text-sm text-destructive" role="alert">
                                            {discoveryError}
                                        </p>
                                    ) : null}
                                </div>
                            </div>
                        </section>

                        <section className="space-y-3.5 border-t border-border pt-5">
                            <header className="flex items-start gap-2.5">
                                <SlidersHorizontal aria-hidden="true" className="mt-0.5 size-4 text-muted-foreground" />
                                <div>
                                    <h3 className="text-sm font-600 text-foreground">{t('common.modelParameters')}</h3>
                                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{t('common.modelParametersDetail')}</p>
                                </div>
                            </header>
                            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
                                <Field label={t('common.workingDirectory')} className="sm:col-span-2">
                                    <ProfileInput
                                        aria-label={t('common.workingDirectory')}
                                        value={draft.cwd}
                                        onChange={(value) => update('cwd', value)}
                                        maxLength={2048}
                                        required
                                    />
                                </Field>
                                <Field label={t('common.thinkingLevel')}>
                                    {availableThinkingLevels.length === 1 ? (
                                        <div className="flex h-10 items-center rounded-xl border border-[#dadce0] bg-white px-3 text-sm text-foreground">
                                            <ThinkingLevelLabel level={availableThinkingLevels[0]}>
                                                {t(`common.${thinkingKeys[availableThinkingLevels[0]]}`)}
                                            </ThinkingLevelLabel>
                                        </div>
                                    ) : (
                                        <Select
                                            value={draft.thinkingLevel}
                                            onValueChange={(value) => update('thinkingLevel', value as ThinkingLevel)}>
                                            <SelectTrigger className="h-10 w-full rounded-xl border-[#dadce0] bg-white px-3 py-0 text-sm shadow-sm hover:border-[#dadce0] hover:bg-[#f8f9fa] focus-visible:ring-2 focus-visible:ring-foreground/15">
                                                <span className="sr-only">{t('common.thinkingLevel')}: </span>
                                                <ThinkingLevelLabel level={draft.thinkingLevel}>
                                                    {t(`common.${thinkingKeys[draft.thinkingLevel]}`)}
                                                </ThinkingLevelLabel>
                                            </SelectTrigger>
                                            <SelectContent className="shadow-lg">
                                                {availableThinkingLevels.map((level) => (
                                                    <SelectItem key={level} value={level}>
                                                        <ThinkingLevelLabel level={level}>
                                                            {t(`common.${thinkingKeys[level]}`)}
                                                        </ThinkingLevelLabel>
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    )}
                                </Field>
                                <Field
                                    label={t('common.inputModality')}
                                    detail={draft.input ? undefined : t('common.capabilityAuto')}>
                                    <Select
                                        value={draft.input?.includes('image') ? 'text+image' : draft.input ? 'text' : 'auto'}
                                        onValueChange={(value) =>
                                            update(
                                                'input',
                                                value === 'auto' ? undefined : value === 'text' ? ['text'] : ['text', 'image'],
                                            )
                                        }>
                                        <SelectTrigger className="h-10 w-full rounded-xl border-[#dadce0] bg-white px-3 py-0 text-sm shadow-sm hover:border-[#dadce0] hover:bg-[#f8f9fa] focus-visible:ring-2 focus-visible:ring-foreground/15">
                                            <span className="sr-only">{t('common.inputModality')}: </span>
                                            <span className="min-w-0 truncate">
                                                {t(
                                                    draft.input?.includes('image')
                                                        ? 'common.inputTextImage'
                                                        : draft.input
                                                          ? 'common.inputText'
                                                          : 'common.capabilityAuto',
                                                )}
                                            </span>
                                        </SelectTrigger>
                                        <SelectContent className="shadow-lg">
                                            <SelectItem value="auto">{t('common.capabilityAuto')}</SelectItem>
                                            <SelectItem value="text">{t('common.inputText')}</SelectItem>
                                            <SelectItem value="text+image">{t('common.inputTextImage')}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </Field>
                                <Field
                                    label={t('common.reasoningSupport')}
                                    detail={draft.reasoning === undefined ? t('common.capabilityAuto') : undefined}>
                                    <Select
                                        value={
                                            draft.reasoning === undefined ? 'auto' : draft.reasoning ? 'supported' : 'unsupported'
                                        }
                                        onValueChange={(value) =>
                                            update('reasoning', value === 'auto' ? undefined : value === 'supported')
                                        }>
                                        <SelectTrigger className="h-10 w-full rounded-xl border-[#dadce0] bg-white px-3 py-0 text-sm shadow-sm hover:border-[#dadce0] hover:bg-[#f8f9fa] focus-visible:ring-2 focus-visible:ring-foreground/15">
                                            <span className="sr-only">{t('common.reasoningSupport')}: </span>
                                            <span className="min-w-0 truncate">
                                                {t(
                                                    draft.reasoning === undefined
                                                        ? 'common.capabilityAuto'
                                                        : draft.reasoning
                                                          ? 'common.reasoningSupported'
                                                          : 'common.reasoningUnsupported',
                                                )}
                                            </span>
                                        </SelectTrigger>
                                        <SelectContent className="shadow-lg">
                                            <SelectItem value="auto">{t('common.capabilityAuto')}</SelectItem>
                                            <SelectItem value="supported">{t('common.reasoningSupported')}</SelectItem>
                                            <SelectItem value="unsupported">{t('common.reasoningUnsupported')}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </Field>
                                <div className="space-y-2 sm:col-span-2">
                                    <SliderHeader label={t('common.contextWindow')} value={formatContextWindow(draft.contextWindow)} />
                                    <ContextWindowSlider
                                        ariaLabel={t('common.contextWindow')}
                                        value={draft.contextWindow}
                                        min={Math.min(contextWindowFloor, contextWindowLimit)}
                                        max={contextWindowLimit}
                                        presets={contextWindowPresets}
                                        formatValueText={formatContextWindow}
                                        onValueChange={updateContextWindow}
                                    />
                                </div>
                                <div className="space-y-2 sm:col-span-2">
                                    <SliderHeader label={t('common.maxTokens')} value={formatMaxTokens(maxOutputValue)} />
                                    <RangeSlider
                                        value={maxOutputIndex}
                                        min={0}
                                        max={Math.max(0, maxOutputValues.length - 1)}
                                        step={1}
                                        showTicks
                                        disabled={saving}
                                        aria-label={t('common.maxTokens')}
                                        formatValueText={(index) => formatMaxTokens(maxOutputValues[index] ?? draft.maxTokens)}
                                        onValueChange={(index) => {
                                            const next = maxOutputValues[index];
                                            if (next !== undefined && next !== draft.maxTokens) update('maxTokens', next);
                                        }}
                                    />
                                    <p className="text-xs leading-5 text-muted-foreground">{t('common.maxTokensPresetHint')}</p>
                                </div>
                            </div>
                        </section>

                        {error ? (
                            <p className="text-sm text-destructive" role="alert">
                                {error}
                            </p>
                        ) : null}

                        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                            {selectedProfile && catalog.profiles.length > 1 ? (
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    type="button"
                                    onClick={() => void remove(selectedProfile)}
                                    aria-label={`${t('common.removeModel')}: ${selectedProfile.name}`}
                                    title={t('common.removeModel')}
                                    className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                                    <Trash2 className="size-4" aria-hidden="true" />
                                </Button>
                            ) : (
                                <span />
                            )}
                            <Button variant="primary" size="sm" type="submit" disabled={saving} className="h-9 rounded-lg px-4 text-sm">
                                <Check className="size-4" aria-hidden="true" />
                                {saving ? t('common.loading') : saved ? t('common.saved') : t('common.saveModel')}
                            </Button>
                        </footer>
                    </form>
                </div>
            ) : null}
        </section>
    );
}

const profileInputFieldClass =
    '!h-10 !rounded-lg !border-[#dadce0] !bg-white !shadow-none !ring-0 data-[state=focused]:!border-[#dadce0] data-[state=focused]:!ring-0';

function ProfileInput(props: InputProps) {
    return (
        <Input
            {...props}
            className={`w-full ${props.className ?? ''}`}
            classNames={{
                field: `${profileInputFieldClass} ${props.classNames?.field ?? ''}`,
                input: `!px-3 !text-sm !leading-5 read-only:text-muted-foreground ${props.classNames?.input ?? ''}`,
            }}
        />
    );
}

function SliderHeader({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex min-h-4 items-center justify-between gap-2 text-xs font-600 text-[#3c4043]">
            <span className="min-w-0 truncate">{label}</span>
            <span className="shrink-0 text-[13px] font-600 tabular-nums text-foreground">{value}</span>
        </div>
    );
}

function Field({ label, detail, children, className = '' }: { label: string; detail?: string; children: ReactNode; className?: string }) {
    return (
        <div className={`min-w-0 ${className}`}>
            <div className="mb-1.5 flex min-h-4 items-center justify-between gap-2 text-xs font-600 text-[#3c4043]">
                <span>{label}</span>
                {detail ? <span className="shrink-0 text-[11px] font-400 text-muted-foreground">{detail}</span> : null}
            </div>
            {children}
        </div>
    );
}
