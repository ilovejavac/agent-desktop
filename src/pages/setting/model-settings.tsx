import { Bot, Check, LoaderCircle, Plus, RefreshCw, SlidersHorizontal, Star, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TurnProtocol } from '@centlu/agent-core';
import type { DiscoveredModel, ModelCatalog, ModelProfileInput, ModelProfileView, ThinkingLevel } from '~/service/model/model.model.ts';
import { desktop } from '@/shared/lib/ipc.ts';
import { Button } from '@/shared/ui/motion/button/base.tsx';
import { ThinkingLevelLabel } from '@/shared/ui/agents/thinking-level-label.tsx';
import { Input, type InputProps } from '@/shared/ui/motion/input.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/shared/ui/motion/select.tsx';
import { capturePointer, releasePointer, TOUCH_GESTURE_CLASS } from '@/lib/touch.ts';

type ModelDraft = Omit<ModelProfileInput, 'apiKey'> & { apiKey: string };

const contextWindowPresets = [128_000, 200_000, 256_000, 400_000, 512_000, 1_000_000];
const contextWindowFloor = 128_000;
const contextWindowMagnetRadius = 8_000;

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
        maxTokens: profile.maxTokens,
        thinkingLevel: profile.thinkingLevel,
        thinkingLevels: profile.thinkingLevels,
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
        maxTokens: Math.min(source?.maxTokens ?? 8192, source?.contextWindow ?? 128000),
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
            return {
                ...current,
                model: model.id,
                contextWindow,
                contextWindowLimit,
                maxTokens: Math.min(model.maxTokens ?? current.maxTokens, contextWindow),
                thinkingLevel,
                thinkingLevels: model.thinkingLevels,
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
                      maxTokens: Math.min(current.maxTokens, nextContextWindow),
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
                                <Field label={t('common.modelName')}>
                                    <ProfileInput
                                        aria-label={t('common.modelName')}
                                        value={draft.name}
                                        onChange={(value) => update('name', value)}
                                        maxLength={100}
                                        required
                                    />
                                </Field>
                                <Field label={t('common.modelId')}>
                                    <ProfileInput
                                        aria-label={t('common.modelId')}
                                        value={draft.modelId}
                                        onChange={(value) => update('modelId', value)}
                                        readOnly={!newProfile}
                                        required
                                    />
                                </Field>
                                <Field label={t('common.protocol')}>
                                    <Select value={draft.protocol} onValueChange={(value) => update('protocol', value as TurnProtocol)} animated={false}>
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
                                        <Select
                                            value={discoveredModels.find(({ id }) => id === draft.model)?.id}
                                            disabled={saving || discovering}
                                            animated={false}
                                            onValueChange={(value) => {
                                                const model = discoveredModels.find(({ id }) => id === value);
                                                if (model) applyDiscoveredModel(model);
                                            }}>
                                            <SelectTrigger className="h-10 w-full rounded-xl border-[#dadce0] bg-[#f8f9fa] px-3 py-0 text-sm shadow-sm hover:border-[#c5c9cc] hover:bg-[#f1f3f4] focus-visible:ring-2 focus-visible:ring-foreground/15">
                                                <span className="flex min-w-0 items-center gap-2">
                                                    <span className="sr-only">{t('common.discoveredModels')}: </span>
                                                    <Bot aria-hidden="true" className="size-4 shrink-0 text-[#5f6368]" />
                                                    <span className="min-w-0 truncate text-left">
                                                        {t('common.selectDiscoveredModel', { count: discoveredModels.length })}
                                                    </span>
                                                </span>
                                            </SelectTrigger>
                                            <SelectContent className="max-h-64 overflow-y-auto shadow-lg">
                                                {discoveredModels.map((model) => (
                                                    <SelectItem key={model.id} value={model.id}>
                                                        <span className="flex min-w-0 flex-col items-start">
                                                            <span className="max-w-full truncate text-foreground">{model.name}</span>
                                                            <span className="max-w-full truncate text-xs text-muted-foreground">
                                                                {model.id}
                                                            </span>
                                                        </span>
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                ) : null}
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
                                <div className="flex min-w-0 flex-wrap items-center gap-3 sm:col-span-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        type="button"
                                        onClick={() => void discover()}
                                        disabled={
                                            discovering || saving || !draft.baseurl || (!draft.apiKey && !selectedProfile?.apiKeyConfigured)
                                        }
                                        className="h-9 rounded-lg border-[#dadce0] px-3 text-sm shadow-sm hover:bg-[#f8f9fa]">
                                        {discovering ? (
                                            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                                        ) : (
                                            <RefreshCw aria-hidden="true" className="size-4" />
                                        )}
                                        {discovering ? t('common.discoveringModels') : t('common.discoverModels')}
                                    </Button>
                                    {discoveredModels.length > 0 ? (
                                        <span className="text-xs text-muted-foreground" role="status" aria-live="polite">
                                            {t('common.discoveredModelsCount', { count: discoveredModels.length })}
                                        </span>
                                    ) : null}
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
                                            onValueChange={(value) => update('thinkingLevel', value as ThinkingLevel)}
                                            animated={false}>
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
                                <div className="sm:col-span-2">
                                    <ContextWindowSlider
                                        ariaLabel={t('common.contextWindow')}
                                        value={draft.contextWindow}
                                        min={Math.min(contextWindowFloor, contextWindowLimit)}
                                        max={contextWindowLimit}
                                        onValueChange={updateContextWindow}
                                    />
                                </div>
                                <Field label={t('common.maxTokens')}>
                                    <ProfileInput
                                        aria-label={t('common.maxTokens')}
                                        type="number"
                                        min={1}
                                        step={1}
                                        value={String(draft.maxTokens)}
                                        onChange={(value) => update('maxTokens', Number(value))}
                                        required
                                    />
                                </Field>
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

function ContextWindowSlider({
    ariaLabel,
    value,
    min,
    max,
    onValueChange,
}: {
    ariaLabel: string;
    value: number;
    min: number;
    max: number;
    onValueChange: (value: number) => void;
}) {
    const trackRef = useRef<HTMLDivElement>(null);
    const sliderRef = useRef<HTMLButtonElement>(null);
    const drag = useRef<{ id: number; left: number; offset: number; x: number } | null>(null);
    const [width, setWidth] = useState(292);
    const handleStart = 8;
    const handleEnd = Math.max(handleStart, width - 12);
    const safeMax = Math.max(min, max);
    const range = safeMax - min;
    const current = Math.min(safeMax, Math.max(min, value));
    const percent = range > 0 ? (current - min) / range : 0;
    const handleX = handleStart + percent * (handleEnd - handleStart);
    const markers = range > 0 ? contextWindowPresets.filter((preset) => preset >= min && preset <= max) : [];

    useLayoutEffect(() => {
        const track = trackRef.current;
        if (!track) return;
        const measure = () => {
            const next = track.getBoundingClientRect().width;
            if (next > 0) setWidth(next);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(track);
        return () => observer.disconnect();
    }, []);

    const valueAt = (x: number) => {
        if (range <= 0) return min;
        const raw = min + ((x - handleStart) / (handleEnd - handleStart)) * range;
        return Math.min(safeMax, Math.max(min, Math.round(raw / 1_000) * 1_000));
    };

    const finishDrag = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean) => {
        const active = drag.current;
        if (!active || active.id !== event.pointerId) return;
        drag.current = null;
        if (commit) {
            const x = event.type === 'pointerup' ? event.clientX - active.left - active.offset : active.x;
            onValueChange(valueAt(Math.min(handleEnd, Math.max(handleStart, x))));
        }
        releasePointer(event.currentTarget, event.pointerId);
    };

    return (
        <div
            ref={trackRef}
            onPointerDown={(event) => {
                if (event.button !== 0 || drag.current || range <= 0) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const pointerX = event.clientX - rect.left;
                const offset = Math.abs(pointerX - handleX) <= 12 ? pointerX - handleX : 0;
                drag.current = { id: event.pointerId, left: rect.left, offset, x: handleX };
                event.preventDefault();
                capturePointer(event.currentTarget, event.pointerId);
                sliderRef.current?.focus({ preventScroll: true });
                const x = Math.min(handleEnd, Math.max(handleStart, pointerX - offset));
                drag.current.x = x;
                onValueChange(valueAt(x));
            }}
            onPointerMove={(event) => {
                const active = drag.current;
                if (!active || active.id !== event.pointerId) return;
                const x = Math.min(handleEnd, Math.max(handleStart, event.clientX - active.left - active.offset));
                active.x = x;
                onValueChange(valueAt(x));
            }}
            onPointerUp={(event) => finishDrag(event, true)}
            onPointerCancel={(event) => finishDrag(event, true)}
            onLostPointerCapture={(event) => finishDrag(event, true)}
            className={`relative h-10 w-full touch-none select-none overflow-hidden rounded-lg bg-muted ${TOUCH_GESTURE_CLASS} ${range <= 0 ? 'cursor-not-allowed opacity-60' : 'cursor-grab active:cursor-grabbing'}`}>
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-[2px] inset-y-0 overflow-hidden rounded-lg">
                <div className="absolute inset-y-0 left-0 rounded-lg bg-foreground/15" style={{ width: handleX + 2 }} />
            </div>
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-foreground">
                <span className="absolute left-5 top-1/2 max-w-[40%] -translate-y-1/2 truncate text-sm font-medium leading-5">
                    {ariaLabel}
                </span>
                <span className="absolute right-5 top-1/2 max-w-[40%] -translate-y-1/2 truncate text-[13px] font-semibold leading-[18px] tabular-nums">
                    {formatContextWindow(current)}
                </span>
                <span className="absolute inset-y-0" style={{ left: handleStart, right: width - handleEnd }}>
                    {markers.map((preset) => (
                        <span
                            key={preset}
                            className="absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/25"
                            style={{ left: `${((preset - min) / (safeMax - min)) * 100}%` }}
                        />
                    ))}
                </span>
            </div>
            <span aria-hidden="true" className="pointer-events-none absolute top-2 h-6 w-1 -translate-x-1/2 rounded-full bg-foreground" style={{ left: handleX }} />
            <button
                ref={sliderRef}
                type="button"
                role="slider"
                tabIndex={range > 0 ? 0 : -1}
                aria-label={ariaLabel}
                aria-valuemin={min}
                aria-valuemax={safeMax}
                aria-valuenow={current}
                aria-valuetext={formatContextWindow(current)}
                aria-disabled={range <= 0 || undefined}
                onKeyDown={(event) => {
                    if (range <= 0) return;
                    const next = {
                        ArrowRight: current + 1_000,
                        ArrowUp: current + 1_000,
                        ArrowLeft: current - 1_000,
                        ArrowDown: current - 1_000,
                        PageUp: current + 10_000,
                        PageDown: current - 10_000,
                        Home: min,
                        End: safeMax,
                    }[event.key];
                    if (next !== undefined) {
                        event.preventDefault();
                        onValueChange(Math.min(safeMax, Math.max(min, next)));
                    }
                }}
                className="absolute inset-0 cursor-inherit rounded-lg border-0 outline-none focus-visible:ring-2 focus-visible:ring-foreground/25"
            />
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
