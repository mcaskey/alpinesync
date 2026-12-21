import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  Check,
  Compass,
  ExternalLink,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  Send,
  Settings2,
  Snowflake,
  Sparkles,
  Square,
  Trash2,
  Utensils,
} from 'lucide-react';
import { getPisteDotClass } from '../lib/pisteStyles';
import type { SheetSize } from '../lib/sheetDetents';
import { ExpandableSheet } from './ExpandableSheet';

export type CopilotVoiceName = 'Aoede' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir';

export type CopilotEngineMode = 'gemini' | 'live' | 'metal' | 'offline';

export type CopilotVoiceStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'tool'
  | 'error';

export interface CopilotVoiceState {
  active: boolean;
  status: CopilotVoiceStatus;
  muted: boolean;
  rms: number;
  voiceName: CopilotVoiceName;
  interimUserText?: string;
  interimModelText?: string;
  error?: string | null;
}

export interface CopilotAction {
  type: string;
  label?: string;
  payload?: Record<string, unknown>;
}

export interface CopilotPlaceCard {
  id: string;
  name: string;
  distanceLabel?: string;
  dietaryNote?: string;
  category?: string;
  lngLat?: [number, number];
}

export interface CopilotPowderRunCard {
  edgeId: string;
  name: string;
  score: number;
  difficulty?: string;
  aspectCardinal?: string;
  topElevationM?: number;
  slopeDeg?: number;
  center?: [number, number];
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp?: number;
  actions?: CopilotAction[];
  showAvalancheKey?: boolean;
  places?: CopilotPlaceCard[];
  powderRuns?: CopilotPowderRunCard[];
}

export interface CopilotContextSnapshot {
  mountainName?: string;
  mountainId?: string;
  is3d?: boolean;
  powderOverlay?: boolean;
  avalancheOverlay?: boolean;
  summitWindKmh?: number | null;
  snowfall24hCm?: number | null;
  online?: boolean;
}

export interface AlpineCopilotPanelProps {
  context: CopilotContextSnapshot;
  messages?: CopilotMessage[];
  isSending?: boolean;
  engineMode?: CopilotEngineMode;
  voiceState?: CopilotVoiceState;
  metalUrl?: string;
  sheetSize?: SheetSize | 'half' | 'full';
  initialAutoStartVoice?: boolean;
  onChangeSheetSize?: (next: SheetSize) => void;
  onClose: () => void;
  onSendMessage?: (text: string) => void | Promise<void>;
  onClearMessages?: () => void;
  onExecuteActions?: (actions: CopilotAction[]) => void;
  onStartVoice?: (voiceName: CopilotVoiceName) => void | Promise<void>;
  onStopVoice?: () => void;
  onToggleMute?: () => void;
  onVoiceNameChange?: (voiceName: CopilotVoiceName) => void;
  onMetalUrlChange?: (url: string) => void;
  onVoiceStateChange?: (state: CopilotVoiceState) => void;
}

const VOICE_OPTIONS: CopilotVoiceName[] = ['Aoede', 'Puck', 'Charon', 'Kore', 'Fenrir'];

const STARTER_PROMPTS: Array<{
  id: string;
  testId?: string;
  prompt: string;
  label: string;
}> = [
  {
    id: 'powder',
    testId: 'copilot-prompt-powder',
    prompt: 'Show me where the powder is at today, and show the avalanche layers',
    label: 'Show me where the powder is at today, and show the avalanche layers',
  },
  {
    id: 'vegan',
    testId: 'copilot-prompt-vegan',
    prompt: 'Navigate to vegan lunch',
    label: 'Navigate to vegan lunch',
  },
  {
    id: 'cruiser',
    prompt: 'Best blue cruiser run down',
    label: 'Best blue cruiser run down',
  },
  {
    id: 'weather',
    prompt: 'Check summit wind & snow',
    label: 'Check summit wind & snow',
  },
];

const AVALANCHE_SLOPE_BANDS = [
  { label: '27-30° Caution', dotClass: 'bg-amber-400' },
  { label: '30-35° Moderate', dotClass: 'bg-orange-500' },
  { label: '35-45° Prime Avy', dotClass: 'bg-red-600' },
  { label: '45°+ Extreme', dotClass: 'bg-purple-700' },
] as const;

const VOICE_STATUS_LABELS: Record<CopilotVoiceStatus, string> = {
  idle: 'Voice ready',
  connecting: 'Connecting Gemini 4 Live...',
  listening: 'Listening...',
  speaking: 'Speaking...',
  tool: 'Running tool...',
  error: 'Voice connection paused',
};

function normalizeSheetSize(size?: SheetSize | 'half' | 'full'): SheetSize {
  if (size === 'half') return 'default';
  if (size === 'full') return 'expanded';
  return size ?? 'default';
}

function getActionPillLabel(action: CopilotAction): string {
  if (action.label) return action.label;
  switch (action.type) {
    case 'toggle_powder':
      return 'Powder Runs ON';
    case 'toggle_avalanche':
      return 'Avalanche 30–45° ON';
    case 'route_to':
      return 'Routed';
    case 'toggle_3d':
      return '3D Terrain ON';
    case 'focus_map':
      return 'Map Focused';
    default:
      return action.type.replace(/_/g, ' ');
  }
}

function isAvalancheMessage(msg: CopilotMessage): boolean {
  if (msg.showAvalancheKey) return true;
  return Boolean(
    msg.actions?.some(
      (a) =>
        a.type.toLowerCase().includes('avalanche') ||
        (a.label ?? '').toLowerCase().includes('avalanche'),
    ),
  );
}

export const AlpineCopilotPanel = memo(function AlpineCopilotPanel({
  context,
  messages = [],
  isSending = false,
  engineMode,
  voiceState,
  metalUrl = '',
  sheetSize,
  initialAutoStartVoice = false,
  onChangeSheetSize,
  onClose,
  onSendMessage,
  onClearMessages,
  onExecuteActions,
  onStartVoice,
  onStopVoice,
  onToggleMute,
  onVoiceNameChange,
  onMetalUrlChange,
  onVoiceStateChange,
}: AlpineCopilotPanelProps) {
  const [draft, setDraft] = useState('');
  const [selectedVoice, setSelectedVoice] = useState<CopilotVoiceName>(
    voiceState?.voiceName ?? 'Aoede',
  );
  const [localMetalUrl, setLocalMetalUrl] = useState(metalUrl);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const autoStartedRef = useRef(false);

  const normalizedSize = normalizeSheetSize(sheetSize);

  const resolvedVoiceState: CopilotVoiceState = voiceState ?? {
    active: false,
    status: 'idle',
    muted: false,
    rms: 0,
    voiceName: selectedVoice,
  };

  const isVoiceActive =
    resolvedVoiceState.active ||
    resolvedVoiceState.status === 'connecting' ||
    resolvedVoiceState.status === 'listening' ||
    resolvedVoiceState.status === 'speaking' ||
    resolvedVoiceState.status === 'tool';

  useEffect(() => {
    setLocalMetalUrl(metalUrl);
  }, [metalUrl]);

  useEffect(() => {
    if (voiceState?.voiceName) {
      setSelectedVoice(voiceState.voiceName);
    }
  }, [voiceState?.voiceName]);

  useEffect(() => {
    if (initialAutoStartVoice && !autoStartedRef.current && !isVoiceActive) {
      autoStartedRef.current = true;
      void onStartVoice?.(selectedVoice);
    }
  }, [initialAutoStartVoice, isVoiceActive, onStartVoice, selectedVoice]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isSending]);

  const badgeLabel = useMemo(() => {
    if (isVoiceActive || engineMode === 'live') return 'Gemini 4 Live';
    if (engineMode === 'metal' || localMetalUrl.trim().length > 0) return 'Colab Metal';
    if (engineMode === 'offline' || context.online === false) return 'Offline';
    return 'Gemini';
  }, [context.online, engineMode, isVoiceActive, localMetalUrl]);

  const subtitle = context.mountainName
    ? `${context.mountainName} · ${badgeLabel}`
    : badgeLabel;

  const submitPrompt = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;
    setDraft('');
    void onSendMessage?.(trimmed);
  };

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitPrompt(draft);
  };

  const handleVoiceToggle = () => {
    if (isVoiceActive) {
      onStopVoice?.();
      onVoiceStateChange?.({
        ...resolvedVoiceState,
        active: false,
        status: 'idle',
      });
    } else {
      void onStartVoice?.(selectedVoice);
    }
  };

  const handleVoiceSelect = (nextVoice: CopilotVoiceName) => {
    setSelectedVoice(nextVoice);
    onVoiceNameChange?.(nextVoice);
  };

  const handleMetalUrlBlur = () => {
    onMetalUrlChange?.(localMetalUrl.trim());
  };

  const rmsLevel = Math.min(1, Math.max(0, resolvedVoiceState.rms || 0));
  const meterScales = [
    0.28 + rmsLevel * 0.55,
    0.42 + rmsLevel * 0.58,
    0.34 + rmsLevel * 0.66,
    0.46 + rmsLevel * 0.52,
    0.24 + rmsLevel * 0.48,
  ];

  const headerExtra =
    messages.length > 0 && onClearMessages ? (
      <div className="flex items-center gap-1">
        <button
          type="button"
          data-testid="copilot-clear-btn"
          onClick={onClearMessages}
          aria-label="Clear conversation"
          title="Clear conversation"
          className="hud-press flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)] transition-colors duration-150 hover:text-[var(--color-ink-primary)]"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    ) : undefined;

  return (
    <ExpandableSheet
      ariaLabel="Alpine Copilot"
      title="Alpine Copilot"
      subtitle={subtitle}
      icon={<Sparkles className="h-5 w-5 text-[var(--color-ink-muted)]" />}
      size={normalizedSize}
      variant="tall"
      pinnedLayout
      headerExtra={headerExtra}
      onChangeSize={(next) => onChangeSheetSize?.(next)}
      onClose={onClose}
      closeAriaLabel="Close Alpine Copilot"
      sheetTestId="alpine-copilot-sheet"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-2.5">
        {/* Collapsed-by-default Voice & Compute Settings */}
        <details className="shrink-0 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)]/75 px-3 py-2">
          <summary className="flex min-h-[36px] cursor-pointer list-none items-center justify-between text-xs font-semibold text-[var(--color-ink-muted)]">
            <span className="flex items-center gap-1.5">
              <Settings2 className="h-3.5 w-3.5" />
              <span>Voice &amp; Compute Settings</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span
                data-testid="copilot-engine-badge"
                className="rounded-md border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-ink-primary)]"
              >
                {badgeLabel}
              </span>
              <span className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                {selectedVoice}
              </span>
            </span>
          </summary>
          <div className="mt-2.5 grid gap-2.5 border-t border-[var(--color-border-whisper)] pt-2.5">
            <label className="grid gap-1 text-[11px] font-semibold text-[var(--color-ink-muted)]">
              <span>Gemini Live Voice</span>
              <select
                aria-label="Copilot voice"
                value={selectedVoice}
                onChange={(e) => handleVoiceSelect(e.target.value as CopilotVoiceName)}
                className="min-h-[44px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-xs font-medium text-[var(--color-ink-primary)]"
              >
                {VOICE_OPTIONS.map((voice) => (
                  <option key={voice} value={voice}>
                    {voice}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-[11px] font-semibold text-[var(--color-ink-muted)]">
              <span>Colab GPU Metal URL (optional)</span>
              <input
                type="url"
                aria-label="Colab Metal endpoint URL"
                value={localMetalUrl}
                onChange={(e) => setLocalMetalUrl(e.target.value)}
                onBlur={handleMetalUrlBlur}
                placeholder="http://127.0.0.1:8081/v1"
                className="min-h-[44px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-[16px] text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)]/70 sm:text-sm"
              />
            </label>
          </div>
        </details>

        {/* Live Voice Banner */}
        {isVoiceActive && (
          <div
            role="status"
            aria-live="polite"
            className="shrink-0 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-6 items-center gap-0.5" aria-hidden="true">
                  {meterScales.map((scale, idx) => (
                    <span
                      key={idx}
                      className="h-5 w-1 origin-center rounded-full bg-[var(--color-ink-primary)] transition-transform duration-100"
                      style={{ transform: `scaleY(${scale.toFixed(2)})` }}
                    />
                  ))}
                </div>
                <div>
                  <p className="text-xs font-semibold text-[var(--color-ink-primary)]">
                    {VOICE_STATUS_LABELS[resolvedVoiceState.status]}
                  </p>
                  <p className="text-[11px] text-[var(--color-ink-muted)]">
                    Voice: {resolvedVoiceState.voiceName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={resolvedVoiceState.muted ? 'Unmute microphone' : 'Mute microphone'}
                  aria-pressed={resolvedVoiceState.muted}
                  className="hud-press flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                >
                  {resolvedVoiceState.muted ? (
                    <MicOff className="h-3.5 w-3.5" />
                  ) : (
                    <Mic className="h-3.5 w-3.5" />
                  )}
                  <span>{resolvedVoiceState.muted ? 'Unmute' : 'Mute'}</span>
                </button>
                <button
                  type="button"
                  data-testid="copilot-voice-stop-btn"
                  onClick={handleVoiceToggle}
                  className="hud-press flex min-h-[44px] items-center gap-1 rounded-xl bg-[var(--color-control-selected-bg)] px-2.5 text-xs font-semibold text-[var(--color-control-selected-fg)]"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>End Voice</span>
                </button>
              </div>
            </div>

            {(resolvedVoiceState.interimUserText || resolvedVoiceState.interimModelText) && (
              <div className="mt-2 space-y-1 border-t border-[var(--color-border-whisper)] pt-2 text-xs">
                {resolvedVoiceState.interimUserText && (
                  <p className="text-[var(--color-ink-muted)]">
                    You: {resolvedVoiceState.interimUserText}
                  </p>
                )}
                {resolvedVoiceState.interimModelText && (
                  <p className="font-medium text-[var(--color-ink-primary)]">
                    Copilot: {resolvedVoiceState.interimModelText}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Empty State or Message List */}
        {messages.length === 0 ? (
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
            <p className="text-xs font-medium text-[var(--color-ink-muted)]">
              Ask for powder stashes, avalanche slope angles, vegan dining, or live mountain conditions.
            </p>
            <div className="grid gap-1.5">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={item.testId}
                  onClick={() => submitPrompt(item.prompt)}
                  className="hud-press flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2 text-left text-xs font-medium text-[var(--color-ink-primary)] transition-colors duration-150 hover:bg-[var(--color-border-whisper)]"
                >
                  <span>{item.label}</span>
                  <Compass className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div
            aria-live="polite"
            className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain pr-0.5"
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const showAvyKey = !isUser && isAvalancheMessage(msg);
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1.5 ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      isUser
                        ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                        : 'border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  </div>

                  {/* Inline Action Pills */}
                  {!isUser && msg.actions && msg.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {msg.actions.map((action, idx) => (
                        <span
                          key={`${msg.id}-act-${idx}`}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink-primary)]"
                        >
                          <Check className="h-3 w-3 text-[var(--color-ops-open)]" />
                          <span>{getActionPillLabel(action)}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Avalanche Slope Key */}
                  {showAvyKey && (
                    <div className="w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-2.5">
                      <p className="mb-1.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                        Avalanche Slope Key
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {AVALANCHE_SLOPE_BANDS.map((band) => (
                          <div
                            key={band.label}
                            className="flex items-center gap-1.5 text-[11px] text-[var(--color-ink-muted)]"
                          >
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${band.dotClass}`}
                              aria-hidden="true"
                            />
                            <span className="tabular-nums">{band.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Interactive Place Cards */}
                  {!isUser && msg.places && msg.places.length > 0 && (
                    <div className="grid w-full gap-1.5">
                      {msg.places.map((place) => (
                        <div
                          key={place.id}
                          className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-[var(--color-ink-primary)]">
                                <Utensils className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" />
                                <span className="truncate">{place.name}</span>
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-ink-muted)]">
                                {place.distanceLabel && (
                                  <span className="tabular-nums">{place.distanceLabel}</span>
                                )}
                                {place.dietaryNote && <span>{place.dietaryNote}</span>}
                              </div>
                            </div>
                          </div>
                          <div className="mt-2 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onExecuteActions?.([
                                  {
                                    type: 'route_to',
                                    label: `Routed to ${place.name}`,
                                    payload: {
                                      id: place.id,
                                      name: place.name,
                                      lngLat: place.lngLat,
                                    },
                                  },
                                ])
                              }
                              className="hud-press flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-[var(--color-action-primary-bg)] px-2.5 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              <span>Route Here</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onExecuteActions?.([
                                  {
                                    type: 'focus_map',
                                    label: `Showing ${place.name}`,
                                    payload: {
                                      id: place.id,
                                      name: place.name,
                                      lngLat: place.lngLat,
                                    },
                                  },
                                ])
                              }
                              className="hud-press flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                            >
                              <MapPin className="h-3.5 w-3.5" />
                              <span>Show on Map</span>
                            </button>
                            {place.lngLat && (
                              <a
                                href={
                                  typeof navigator !== 'undefined' &&
                                  /iphone|ipad|ipod/i.test(navigator.userAgent || '')
                                    ? `maps://?daddr=${place.lngLat[1]},${place.lngLat[0]}&dirflg=w`
                                    : `https://www.google.com/maps/dir/?api=1&destination=${place.lngLat[1]},${place.lngLat[0]}&travelmode=walking`
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Open walking directions in Maps"
                                className="hud-press flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>Maps</span>
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Interactive Powder Run Cards */}
                  {!isUser && msg.powderRuns && msg.powderRuns.length > 0 && (
                    <div className="grid w-full gap-1.5">
                      {msg.powderRuns.map((run) => (
                        <div
                          key={run.edgeId}
                          className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${getPisteDotClass(run.difficulty as never)}`}
                                aria-hidden="true"
                              />
                              <p className="truncate text-xs font-semibold text-[var(--color-ink-primary)]">
                                {run.name}
                              </p>
                            </div>
                            <span className="tabular-nums shrink-0 rounded-lg bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-ink-primary)]">
                              {Math.round(run.score)}/100
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-ink-muted)]">
                            {run.aspectCardinal && (
                              <span className="flex items-center gap-1">
                                <Snowflake className="h-3 w-3" />
                                <span>{run.aspectCardinal} aspect</span>
                              </span>
                            )}
                            {typeof run.topElevationM === 'number' && (
                              <span className="tabular-nums">{Math.round(run.topElevationM)}m</span>
                            )}
                            {typeof run.slopeDeg === 'number' && (
                              <span className="tabular-nums">{Math.round(run.slopeDeg)}°</span>
                            )}
                          </div>
                          <div className="mt-2 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onExecuteActions?.([
                                  {
                                    type: 'focus_map',
                                    label: `Showing ${run.name}`,
                                    payload: {
                                      edgeId: run.edgeId,
                                      name: run.name,
                                      center: run.center,
                                    },
                                  },
                                ])
                              }
                              className="hud-press flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                            >
                              <MapPin className="h-3.5 w-3.5" />
                              <span>Show on Map</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onExecuteActions?.([
                                  {
                                    type: 'route_to',
                                    label: `Routed to ${run.name}`,
                                    payload: {
                                      edgeId: run.edgeId,
                                      name: run.name,
                                      lngLat: run.center,
                                    },
                                  },
                                ])
                              }
                              className="hud-press flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-[var(--color-action-primary-bg)] px-2.5 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              <span>Route</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-start">
                <div className="rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2 text-xs text-[var(--color-ink-muted)]">
                  Thinking...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}

        {/* Bottom Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="flex shrink-0 items-center gap-1.5 border-t border-[var(--color-border-whisper)] pt-2"
        >
          <input
            type="text"
            data-testid="copilot-chat-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask about powder, avalanche layers, vegan lunch..."
            aria-label="Ask Alpine Copilot"
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-[16px] text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)]/75 sm:text-sm"
          />
          <button
            type="submit"
            data-testid="copilot-send-btn"
            aria-label="Send message"
            disabled={!draft.trim() || isSending}
            className="hud-press flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--color-action-primary-bg)] text-[var(--color-action-primary-fg)] disabled:bg-[var(--color-bg-surface)] disabled:text-[var(--color-ink-muted)] disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
          <button
            type="button"
            data-testid="copilot-voice-toggle-btn"
            aria-label={isVoiceActive ? 'Stop Gemini Live voice' : 'Start Gemini Live voice'}
            aria-pressed={isVoiceActive}
            onClick={handleVoiceToggle}
            className={`hud-press flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl transition-colors duration-150 ${
              isVoiceActive
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
            }`}
          >
            <Mic className={`h-4 w-4 ${isVoiceActive ? 'animate-pulse' : ''}`} />
          </button>
        </form>
      </div>
    </ExpandableSheet>
  );
});
