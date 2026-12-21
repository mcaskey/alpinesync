import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CopilotAction as PanelCopilotAction,
  CopilotEngineMode,
  CopilotMessage as PanelCopilotMessage,
  CopilotPlaceCard,
  CopilotPowderRunCard,
  CopilotVoiceName,
  CopilotVoiceState,
} from '../components/AlpineCopilotPanel';
import { runLocalCopilotFallback } from '../lib/copilotLocalFallback';
import {
  buildCopilotSystemPrompt,
  fetchCopilotStatus,
  fetchLiveVoiceToken,
  searchCopilotPlaces,
  sendCopilotChat,
  type CopilotAction,
  type CopilotBasemapMode,
  type CopilotChatResponse,
  type CopilotCompassMode,
  type CopilotContextSnapshot,
  type CopilotPanelId,
  type CopilotPlaceResult,
  type CopilotStatusResponse,
} from '../lib/copilotTools';
import {
  BrowserSpeechVoiceFallback,
  GeminiLiveVoiceSession,
  unlockLivePlaybackContext,
  type GeminiLiveVoiceState,
} from '../lib/geminiLiveVoice';

const METAL_URL_KEY = 'alpinesync:copilot_metal_url_v1';
const PREFER_METAL_KEY = 'alpinesync:copilot_prefer_metal_v1';
const VOICE_NAME_KEY = 'alpinesync:copilot_voice_name_v1';

function readStorage(key: string, fallback = ''): string {
  if (typeof window === 'undefined') return fallback;
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (value) {
      window.localStorage.setItem(key, value);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function formatDistanceLabel(place: CopilotPlaceResult): string | undefined {
  if (typeof place.distanceM === 'number' && Number.isFinite(place.distanceM)) {
    return place.distanceM >= 1000
      ? `${(place.distanceM / 1000).toFixed(1)} km`
      : `${Math.round(place.distanceM)} m`;
  }
  return place.subtitle || undefined;
}

function toPanelAction(action: CopilotAction): PanelCopilotAction {
  switch (action.type) {
    case 'set_map_layers': {
      const labels: string[] = [];
      if (action.showPowderRuns === true) labels.push('Powder Runs ON');
      if (action.showAvalancheLayers === true) labels.push('Avalanche 30–45° ON');
      if (action.is3D === true) labels.push('3D Terrain ON');
      if (action.basemapMode) labels.push(`${action.basemapMode} map`);
      return {
        type:
          action.showAvalancheLayers === true
            ? 'toggle_avalanche'
            : action.showPowderRuns === true
              ? 'toggle_powder'
              : action.is3D === true
                ? 'toggle_3d'
                : 'set_map_layers',
        label: labels.join(' · ') || action.reason || 'Layers updated',
      };
    }
    case 'navigate_to':
      return {
        type: 'route_to',
        label: `Route: ${action.targetName}`,
      };
    case 'fly_to':
      return {
        type: 'focus_map',
        label: `Map: ${action.label}`,
      };
    case 'switch_mountain':
      return {
        type: 'switch_mountain',
        label: `Mountain: ${action.mountainQuery}`,
      };
    case 'open_panel':
      return {
        type: 'open_panel',
        label: `Opened ${action.panel.replace(/_/g, ' ')}`,
      };
    case 'clear_route':
      return {
        type: 'clear_route',
        label: 'Route cleared',
      };
    case 'highlight_powder':
      return {
        type: 'toggle_powder',
        label: action.title || 'Powder Stashes',
      };
    default:
      return { type: 'action', label: 'Updated' };
  }
}

function responseToPanelMessage(
  id: string,
  resp: CopilotChatResponse,
): PanelCopilotMessage {
  const places: CopilotPlaceCard[] | undefined =
    resp.places.length > 0
      ? resp.places.map((p) => ({
          id: p.id,
          name: p.name,
          distanceLabel: formatDistanceLabel(p),
          dietaryNote: p.dietaryNote,
          category: p.category,
          lngLat: [p.lng, p.lat],
        }))
      : undefined;

  const powderRuns: CopilotPowderRunCard[] | undefined =
    resp.powderRuns.length > 0
      ? resp.powderRuns.map((r) => ({
          edgeId: r.edgeId,
          name: r.name,
          score: r.score,
          difficulty: r.difficulty,
          aspectCardinal: r.aspectCardinal,
          topElevationM: r.topElevationM,
          slopeDeg: r.slopeDeg,
          center: r.center,
        }))
      : undefined;

  const showAvalancheKey = Boolean(
    resp.avalancheBrief ||
      resp.actions.some(
        (a) => a.type === 'set_map_layers' && a.showAvalancheLayers === true,
      ),
  );

  return {
    id,
    role: 'assistant',
    text: resp.reply,
    timestamp: Date.now(),
    actions: resp.actions.map(toPanelAction),
    showAvalancheKey,
    places,
    powderRuns,
  };
}

export interface UseAlpineCopilotOptions {
  open: boolean;
  online: boolean;
  context: CopilotContextSnapshot | null;
  onExecuteAction: (action: CopilotAction) => void | Promise<void>;
}

export function useAlpineCopilot({
  open,
  online,
  context,
  onExecuteAction,
}: UseAlpineCopilotOptions) {
  const [messages, setMessages] = useState<PanelCopilotMessage[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [statusInfo, setStatusInfo] = useState<CopilotStatusResponse | null>(null);
  const [lastProvider, setLastProvider] = useState<string | null>(null);
  const [metalUrl, setMetalUrlState] = useState<string>(() =>
    readStorage(METAL_URL_KEY, ''),
  );
  const [preferMetal, setPreferMetal] = useState<boolean>(
    () => readStorage(PREFER_METAL_KEY, '') === 'true',
  );
  const [voiceState, setVoiceState] = useState<CopilotVoiceState>(() => {
    const saved = readStorage(VOICE_NAME_KEY, 'Aoede') as CopilotVoiceName;
    const valid: CopilotVoiceName[] = ['Aoede', 'Puck', 'Charon', 'Kore', 'Fenrir'];
    return {
      active: false,
      status: 'idle',
      muted: false,
      rms: 0,
      voiceName: valid.includes(saved) ? saved : 'Aoede',
      interimUserText: '',
      interimModelText: '',
      error: null,
    };
  });

  const contextRef = useRef<CopilotContextSnapshot | null>(context);
  contextRef.current = context;
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const onExecuteActionRef = useRef(onExecuteAction);
  onExecuteActionRef.current = onExecuteAction;

  const liveSessionRef = useRef<GeminiLiveVoiceSession | null>(null);
  const speechFallbackRef = useRef<BrowserSpeechVoiceFallback | null>(null);
  const interimUserRef = useRef('');
  const interimModelRef = useRef('');
  const statusFetchedRef = useRef(false);

  // Lazy status probe only when panel opens
  useEffect(() => {
    if (!open || !online || statusFetchedRef.current) return;
    statusFetchedRef.current = true;
    void fetchCopilotStatus()
      .then((res) => setStatusInfo(res))
      .catch(() => undefined);
  }, [open, online]);

  // Cleanup voice sessions on unmount
  useEffect(() => {
    return () => {
      liveSessionRef.current?.disconnect();
      liveSessionRef.current = null;
      speechFallbackRef.current?.stop();
      speechFallbackRef.current = null;
    };
  }, []);

  const setMetalUrl = useCallback((nextUrl: string) => {
    const trimmed = nextUrl.trim();
    setMetalUrlState(trimmed);
    const shouldPrefer = trimmed.length > 0;
    setPreferMetal(shouldPrefer);
    writeStorage(METAL_URL_KEY, trimmed);
    writeStorage(PREFER_METAL_KEY, shouldPrefer ? 'true' : '');
  }, []);

  const setVoiceName = useCallback((nextVoice: CopilotVoiceName) => {
    writeStorage(VOICE_NAME_KEY, nextVoice);
    setVoiceState((prev) => ({ ...prev, voiceName: nextVoice }));
  }, []);

  const applyActions = useCallback((actions: CopilotAction[]) => {
    for (const act of actions) {
      void onExecuteActionRef.current(act);
    }
  }, []);

  const sendMessage = useCallback(
    async (text: string): Promise<string> => {
      const trimmed = text.trim();
      const ctx = contextRef.current;
      if (!trimmed || !ctx) return '';

      const userMsg: PanelCopilotMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text: trimmed,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsSending(true);

      try {
        let resp: CopilotChatResponse;
        if (!onlineRef.current) {
          resp = runLocalCopilotFallback(trimmed, ctx);
        } else {
          try {
            const history = messagesRef.current.slice(-8).map((m) => ({
              role: m.role,
              text: m.text,
            }));
            resp = await sendCopilotChat({
              message: trimmed,
              history,
              context: ctx,
              metalBaseUrl: metalUrl.trim() || undefined,
              preferMetal: preferMetal || metalUrl.trim().length > 0,
            });
          } catch {
            resp = runLocalCopilotFallback(trimmed, ctx);
          }
        }

        setLastProvider(resp.provider);
        applyActions(resp.actions);

        const assistantMsg = responseToPanelMessage(
          `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          resp,
        );
        setMessages((prev) => [...prev, assistantMsg]);
        return resp.reply;
      } finally {
        setIsSending(false);
      }
    },
    [applyActions, metalUrl, preferMetal],
  );

  const handleLiveToolCall = useCallback(
    async (name: string, args: Record<string, unknown>): Promise<unknown> => {
      const ctx = contextRef.current;
      if (!ctx) return { ok: false, error: 'Map context not ready' };

      switch (name) {
        case 'set_map_layers': {
          const action: CopilotAction = {
            type: 'set_map_layers',
            showPowderRuns:
              typeof args.show_powder_runs === 'boolean' ? args.show_powder_runs : undefined,
            showAvalancheLayers:
              typeof args.show_avalanche_layers === 'boolean'
                ? args.show_avalanche_layers
                : undefined,
            showAttractions:
              typeof args.show_attractions === 'boolean' ? args.show_attractions : undefined,
            is3D: typeof args.is_3d === 'boolean' ? args.is_3d : undefined,
            basemapMode:
              typeof args.basemap_mode === 'string'
                ? (args.basemap_mode as CopilotBasemapMode)
                : undefined,
            compassMode:
              typeof args.compass_mode === 'string'
                ? (args.compass_mode as CopilotCompassMode)
                : undefined,
            squadHeatmap:
              typeof args.squad_heatmap === 'boolean' ? args.squad_heatmap : undefined,
            autoRoutes:
              typeof args.auto_routes === 'boolean' ? args.auto_routes : undefined,
            reason: typeof args.reason === 'string' ? args.reason : undefined,
          };
          await onExecuteActionRef.current(action);
          return { ok: true, applied: action };
        }

        case 'get_powder_report': {
          const minScore = typeof args.min_score === 'number' ? args.min_score : 0;
          const difficulty =
            typeof args.difficulty === 'string' ? args.difficulty.toLowerCase() : null;
          const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(8, args.limit)) : 5;
          const filtered = ctx.powderRuns
            .filter(
              (r) =>
                r.score >= minScore &&
                (!difficulty || r.difficulty.toLowerCase() === difficulty),
            )
            .slice(0, limit);
          if (filtered.length > 0) {
            await onExecuteActionRef.current({
              type: 'highlight_powder',
              runIds: filtered.map((r) => r.edgeId),
              title: 'Top Powder Runs',
            });
          }
          return {
            ok: true,
            mountain: ctx.activeMountain.name,
            weather: ctx.weather ?? null,
            runs: filtered.map((r) => ({
              name: r.name,
              difficulty: r.difficulty,
              score: Math.round(r.score),
              aspect: r.aspectCardinal,
              slopeDeg: Math.round(r.slopeDeg),
              topElevationM: Math.round(r.topElevationM),
            })),
          };
        }

        case 'search_places_and_navigate': {
          const query = typeof args.query === 'string' ? args.query : 'lunch';
          const placeHints = Array.isArray(args.place_hints)
            ? args.place_hints.filter((h): h is string => typeof h === 'string')
            : undefined;
          const dietary = typeof args.dietary === 'string' ? args.dietary : undefined;
          const autoNavigate = args.auto_navigate !== false;

          const localSpots = [
            ...ctx.localFeatures.slice(0, 60).map((f) => ({
              name: f.name,
              subtitle: f.subtitle,
              lat: f.lat,
              lng: f.lng,
              kind: f.kind,
            })),
            ...ctx.attractions.slice(0, 40).map((a) => ({
              name: a.title,
              subtitle: a.category,
              lat: a.lat,
              lng: a.lng,
              kind: a.category,
            })),
          ];

          let places: CopilotPlaceResult[] = [];
          try {
            const res = await searchCopilotPlaces({
              query,
              placeHints,
              mountainName: ctx.activeMountain.name,
              center: ctx.activeMountain.center,
              dietary,
              localSpots,
            });
            places = res.places;
          } catch {
            const fallback = runLocalCopilotFallback(query, ctx);
            places = fallback.places;
          }

          const top = places[0];
          if (top && autoNavigate) {
            await onExecuteActionRef.current({
              type: 'navigate_to',
              targetName: top.name,
              lat: top.lat,
              lng: top.lng,
              subtitle: top.subtitle,
            });
          }
          return {
            ok: true,
            places: places.slice(0, 4).map((p) => ({
              name: p.name,
              subtitle: p.subtitle,
              distanceM: p.distanceM,
              dietaryNote: p.dietaryNote,
              lat: p.lat,
              lng: p.lng,
            })),
            navigatedTo: top && autoNavigate ? top.name : null,
          };
        }

        case 'fly_to_location': {
          const label = typeof args.label === 'string' ? args.label : 'Target';
          const lat = Number(args.lat);
          const lng = Number(args.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            return { ok: false, error: 'Invalid coordinates' };
          }
          await onExecuteActionRef.current({
            type: 'fly_to',
            label,
            lat,
            lng,
            zoom: typeof args.zoom === 'number' ? args.zoom : undefined,
            pitch: typeof args.pitch === 'number' ? args.pitch : undefined,
          });
          return { ok: true, label, lat, lng };
        }

        case 'switch_mountain': {
          const mountainQuery =
            typeof args.mountain_query === 'string' ? args.mountain_query : '';
          if (!mountainQuery) return { ok: false, error: 'Missing mountain_query' };
          await onExecuteActionRef.current({
            type: 'switch_mountain',
            mountainQuery,
          });
          return { ok: true, mountainQuery };
        }

        case 'get_mountain_status': {
          return {
            ok: true,
            mountain: ctx.activeMountain,
            weather: ctx.weather ?? null,
            activeLayers: ctx.activeLayers,
            squadMembersCount: ctx.squadMembersCount ?? 0,
          };
        }

        case 'open_app_panel': {
          const panel = args.panel as CopilotPanelId;
          await onExecuteActionRef.current({ type: 'open_panel', panel });
          return { ok: true, panel };
        }

        case 'clear_route': {
          await onExecuteActionRef.current({ type: 'clear_route' });
          return { ok: true, cleared: true };
        }

        default:
          return { ok: false, error: `Unknown tool: ${name}` };
      }
    },
    [],
  );

  const stopVoice = useCallback(() => {
    liveSessionRef.current?.disconnect();
    liveSessionRef.current = null;
    speechFallbackRef.current?.stop();
    speechFallbackRef.current = null;
    interimUserRef.current = '';
    interimModelRef.current = '';
    setVoiceState((prev) => ({
      ...prev,
      active: false,
      status: 'idle',
      rms: 0,
      interimUserText: '',
      interimModelText: '',
    }));
  }, []);

  const startSpeechFallback = useCallback(
    (voiceName: CopilotVoiceName, reason?: string) => {
      if (!BrowserSpeechVoiceFallback.isSupported()) {
        setVoiceState((prev) => ({
          ...prev,
          active: false,
          status: 'error',
          error: reason || 'Microphone speech recognition is not supported in this browser.',
        }));
        return;
      }
      const fallback = new BrowserSpeechVoiceFallback({
        onStateChange: (s: GeminiLiveVoiceState) => {
          setVoiceState((prev) => ({
            ...prev,
            active: s === 'listening' || s === 'speaking' || s === 'connecting' || s === 'tool',
            status: s === 'closed' ? 'idle' : s,
            voiceName,
          }));
        },
        onTranscript: (text, isFinal) => {
          if (!isFinal) {
            setVoiceState((prev) => ({ ...prev, interimUserText: text }));
            return;
          }
          setVoiceState((prev) => ({ ...prev, interimUserText: '' }));
          void sendMessage(text).then((reply) => {
            if (reply && speechFallbackRef.current) {
              speechFallbackRef.current.speak(reply);
            }
          });
        },
        onError: (err) => {
          setVoiceState((prev) => ({
            ...prev,
            error: err.message,
          }));
        },
      });
      speechFallbackRef.current = fallback;
      fallback.start();
    },
    [sendMessage],
  );

  const startVoice = useCallback(
    async (voiceName: CopilotVoiceName) => {
      const ctx = contextRef.current;
      if (!ctx) return;

      stopVoice();
      writeStorage(VOICE_NAME_KEY, voiceName);
      setVoiceState((prev) => ({
        ...prev,
        active: true,
        status: 'connecting',
        muted: false,
        voiceName,
        error: null,
      }));

      if (!onlineRef.current) {
        startSpeechFallback(voiceName, 'Offline mode');
        return;
      }

      const unlockedPlaybackCtx = unlockLivePlaybackContext();
      try {
        const tokenResp = await fetchLiveVoiceToken();
        const session = new GeminiLiveVoiceSession({
          token: tokenResp.token,
          wsUrl: tokenResp.wsUrl,
          model: tokenResp.model,
          voiceName,
          playbackContext: unlockedPlaybackCtx,
          systemPrompt: buildCopilotSystemPrompt(ctx),
          onStateChange: (s) => {
            const active =
              s === 'connecting' || s === 'listening' || s === 'speaking' || s === 'tool';
            setVoiceState((prev) => ({
              ...prev,
              active,
              status: s === 'closed' ? 'idle' : s,
              rms: active ? prev.rms : 0,
            }));
          },
          onMicLevel: (rms) => {
            setVoiceState((prev) => ({ ...prev, rms }));
          },
          onInputTranscript: (text) => {
            interimUserRef.current = `${interimUserRef.current}${text}`;
            setVoiceState((prev) => ({
              ...prev,
              interimUserText: interimUserRef.current.trim(),
            }));
          },
          onOutputTranscript: (text) => {
            interimModelRef.current = `${interimModelRef.current}${text}`;
            setVoiceState((prev) => ({
              ...prev,
              interimModelText: interimModelRef.current.trim(),
            }));
          },
          onTurnComplete: () => {
            const uText = interimUserRef.current.trim();
            const mText = interimModelRef.current.trim();
            interimUserRef.current = '';
            interimModelRef.current = '';
            setVoiceState((prev) => ({
              ...prev,
              interimUserText: '',
              interimModelText: '',
            }));
            if (uText || mText) {
              setMessages((prev) => {
                const next = [...prev];
                if (uText) {
                  next.push({
                    id: `vu-${Date.now()}`,
                    role: 'user',
                    text: uText,
                    timestamp: Date.now(),
                  });
                }
                if (mText) {
                  next.push({
                    id: `va-${Date.now() + 1}`,
                    role: 'assistant',
                    text: mText,
                    timestamp: Date.now(),
                  });
                }
                return next;
              });
            }
          },
          onToolCall: handleLiveToolCall,
          onError: () => {
            liveSessionRef.current?.disconnect();
            liveSessionRef.current = null;
            startSpeechFallback(voiceName);
          },
        });

        liveSessionRef.current = session;
        await session.connect();
      } catch {
        liveSessionRef.current = null;
        if (unlockedPlaybackCtx) {
          void unlockedPlaybackCtx.close().catch(() => {});
        }
        startSpeechFallback(voiceName);
      }
    },
    [handleLiveToolCall, startSpeechFallback, stopVoice],
  );

  const toggleMute = useCallback(() => {
    setVoiceState((prev) => {
      const nextMuted = !prev.muted;
      liveSessionRef.current?.setMuted(nextMuted);
      speechFallbackRef.current?.setMuted(nextMuted);
      return { ...prev, muted: nextMuted, rms: nextMuted ? 0 : prev.rms };
    });
  }, []);

  const executePanelActions = useCallback((panelActions: PanelCopilotAction[]) => {
    for (const act of panelActions) {
      const payload = act.payload ?? {};
      if (act.type === 'route_to') {
        const lngLat = payload.lngLat as [number, number] | undefined;
        if (lngLat && Array.isArray(lngLat) && lngLat.length === 2) {
          void onExecuteActionRef.current({
            type: 'navigate_to',
            targetName: typeof payload.name === 'string' ? payload.name : 'Destination',
            lng: lngLat[0],
            lat: lngLat[1],
          });
        }
      } else if (act.type === 'focus_map') {
        const coords = (payload.lngLat ?? payload.center) as [number, number] | undefined;
        if (coords && Array.isArray(coords) && coords.length === 2) {
          void onExecuteActionRef.current({
            type: 'fly_to',
            label: typeof payload.name === 'string' ? payload.name : 'Target',
            lng: coords[0],
            lat: coords[1],
            zoom: 14.8,
          });
        }
      }
    }
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, []);

  const engineMode: CopilotEngineMode = voiceState.active
    ? 'live'
    : !online || lastProvider === 'offline'
      ? 'offline'
      : metalUrl.trim().length > 0 || lastProvider === 'metal'
        ? 'metal'
        : 'gemini';

  return {
    messages,
    isSending,
    statusInfo,
    engineMode,
    voiceState,
    metalUrl,
    sendMessage,
    clearMessages,
    executePanelActions,
    startVoice,
    stopVoice,
    toggleMute,
    setVoiceName,
    setMetalUrl,
    setVoiceState,
  };
}
