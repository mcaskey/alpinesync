import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  ExternalLink,
  Gift,
  GitMerge,
  LocateFixed,
  Lock,
  MapPin,
  MessageSquare,
  Mic,
  Navigation,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type { AuthSession } from '../lib/authService';
import type {
  AlpineGroup,
  FriendEntry,
  GroupMemberRow,
  GroupMessage,
  GroupStateSnapshot,
  MeetupPinRow,
  UserSearchHit,
} from '../lib/socialService';
import type { IncomingSpeaker } from '../hooks/useWalkieTalkie';
import type { SquadMemberRoute } from '../map/squadRoutesEngine';

export type SquadDrawerTab = 'chat' | 'squad' | 'invite';

export interface SharedSquadRoutePayload {
  title: string;
  originLabel: string;
  destLabel: string;
  originLngLat: [number, number];
  destLngLat: [number, number];
  preset?: 'fastest' | 'cruiser' | 'steepest';
  totalDurationSec: number;
  totalDistanceM: number;
  totalVerticalDropM?: number;
}

export interface SquadDrawerProps {
  open: boolean;
  session: AuthSession | null;
  groups: AlpineGroup[];
  activeGroupId: string | null;
  groupState: GroupStateSnapshot | null;
  friends: FriendEntry[];
  sharingLocation: boolean;
  currentCoords?: {
    lat: number;
    lng: number;
    elev?: number | null;
    mountainName?: string | null;
  } | null;
  radioEnabled: boolean;
  isTalking: boolean;
  micLevel: number;
  incomingSpeaker: IncomingSpeaker | null;
  walkieError?: string | null;
  onClose: () => void;
  onOpenAuth: () => void;
  onOpenAccount?: () => void;
  onSelectGroup: (groupId: string) => void;
  onCreateSquad: (params: {
    name: string;
    mountainName?: string | null;
    lng?: number | null;
    lat?: number | null;
  }) => Promise<unknown>;
  onJoinSquad: (code: string) => Promise<unknown>;
  onSendText: (body: string) => Promise<unknown>;
  onSendPin: (params: {
    label: string;
    lat: number;
    lng: number;
    elev?: number | null;
    note?: string | null;
  }) => Promise<unknown>;
  onToggleSharing: (nextSharing: boolean) => Promise<unknown>;
  onToggleRadio: () => void;
  onStartTalking: () => void;
  onStopTalking: () => void;
  onFocusMember?: (member: GroupMemberRow) => void;
  onInterceptMember?: (member: GroupMemberRow) => void;
  onRouteToPin?: (coords: { lat: number; lng: number; label: string }) => void;
  onRemoveMeetupPin?: (pinId: string) => Promise<unknown>;
  onSearchRiders: (query: string) => Promise<UserSearchHit[]>;
  onAddFriend: (userId: string) => Promise<unknown>;
  onRespondFriend: (friendshipId: string, accept: boolean) => Promise<unknown>;
  onCreateShareLink?: () => Promise<{ url?: string; shareUrl?: string; token?: string } | string | null>;
  onLoadSharedRoute?: (shared: SharedSquadRoutePayload) => void;
  showSquadAutoRoutes?: boolean;
  showSquadHeatmap?: boolean;
  squadRoutes?: SquadMemberRoute[];
  heatmapFilterUserId?: string | null;
  heatmapCrumbCount?: number;
  onToggleSquadAutoRoutes?: () => void;
  onToggleSquadHeatmap?: () => void;
  onSelectHeatmapFilter?: (userId: string | null) => void;
  onNavigateSquadRoute?: (memberId: string) => void;
}

function extractSharedRoute(payload: unknown): SharedSquadRoutePayload | null {
  if (!payload || typeof payload !== 'object' || !('sharedRoute' in payload)) return null;
  const candidate = (payload as { sharedRoute?: unknown }).sharedRoute;
  if (!candidate || typeof candidate !== 'object') return null;
  const r = candidate as Record<string, unknown>;
  if (
    typeof r.title !== 'string' ||
    typeof r.originLabel !== 'string' ||
    typeof r.destLabel !== 'string' ||
    !Array.isArray(r.originLngLat) ||
    r.originLngLat.length < 2 ||
    !Array.isArray(r.destLngLat) ||
    r.destLngLat.length < 2 ||
    typeof r.totalDurationSec !== 'number' ||
    typeof r.totalDistanceM !== 'number'
  ) {
    return null;
  }
  return {
    title: r.title,
    originLabel: r.originLabel,
    destLabel: r.destLabel,
    originLngLat: [Number(r.originLngLat[0]), Number(r.originLngLat[1])],
    destLngLat: [Number(r.destLngLat[0]), Number(r.destLngLat[1])],
    preset:
      r.preset === 'fastest' || r.preset === 'cruiser' || r.preset === 'steepest'
        ? r.preset
        : undefined,
    totalDurationSec: r.totalDurationSec,
    totalDistanceM: r.totalDistanceM,
    totalVerticalDropM:
      typeof r.totalVerticalDropM === 'number' ? r.totalVerticalDropM : undefined,
  };
}

function formatMessageTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function SquadDrawer({
  open,
  session,
  groups,
  activeGroupId,
  groupState,
  friends,
  sharingLocation,
  currentCoords,
  radioEnabled,
  isTalking,
  micLevel,
  incomingSpeaker,
  walkieError,
  onClose,
  onOpenAuth,
  onOpenAccount,
  onSelectGroup,
  onCreateSquad,
  onJoinSquad,
  onSendText,
  onSendPin,
  onToggleSharing,
  onToggleRadio,
  onStartTalking,
  onStopTalking,
  onFocusMember,
  onInterceptMember,
  onRouteToPin,
  onRemoveMeetupPin,
  onSearchRiders,
  onAddFriend,
  onRespondFriend,
  onCreateShareLink,
  onLoadSharedRoute,
  showSquadAutoRoutes = false,
  showSquadHeatmap = false,
  squadRoutes = [],
  heatmapFilterUserId = null,
  heatmapCrumbCount = 0,
  onToggleSquadAutoRoutes,
  onToggleSquadHeatmap,
  onSelectHeatmapFilter,
  onNavigateSquadRoute,
}: SquadDrawerProps) {
  const [activeTab, setActiveTab] = useState<SquadDrawerTab>('chat');
  const [squadPanel, setSquadPanel] = useState<'none' | 'create' | 'join'>('none');
  const [newSquadName, setNewSquadName] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending] = useState(false);
  const [squadBusy, setSquadBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [sentFriendIds, setSentFriendIds] = useState<Record<string, boolean>>({});

  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const [copiedSquadCode, setCopiedSquadCode] = useState(false);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [spectatorLink, setSpectatorLink] = useState<string | null>(null);
  const [copiedSpectator, setCopiedSpectator] = useState(false);

  const activeGroup = useMemo(
    () => groupState?.group ?? groups.find((g) => g.id === activeGroupId) ?? null,
    [groupState?.group, groups, activeGroupId],
  );

  const pendingIncoming = useMemo(
    () => friends.filter((f) => f.status === 'pending' && f.direction === 'incoming'),
    [friends],
  );
  const acceptedFriends = useMemo(
    () => friends.filter((f) => f.status === 'accepted'),
    [friends],
  );

  if (!open) return null;

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSquadName.trim()) return;
    setSquadBusy(true);
    setLocalError(null);
    try {
      await onCreateSquad({
        name: newSquadName.trim(),
        mountainName: currentCoords?.mountainName ?? null,
        lng: currentCoords?.lng ?? null,
        lat: currentCoords?.lat ?? null,
      });
      setNewSquadName('');
      setSquadPanel('none');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to create squad.');
    } finally {
      setSquadBusy(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) return;
    setSquadBusy(true);
    setLocalError(null);
    try {
      await onJoinSquad(joinCodeInput.trim().toUpperCase());
      setJoinCodeInput('');
      setSquadPanel('none');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Squad code not found.');
    } finally {
      setSquadBusy(false);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim() || !activeGroup) return;
    setSending(true);
    setLocalError(null);
    try {
      await onSendText(messageInput.trim());
      setMessageInput('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleDropLocationPin = async () => {
    if (!activeGroup || !currentCoords) {
      setLocalError('Enable GPS or select a resort location first.');
      return;
    }
    setSending(true);
    setLocalError(null);
    try {
      await onSendPin({
        label: currentCoords.mountainName
          ? `Meetup @ ${currentCoords.mountainName}`
          : 'Squad Meetup Pin',
        lat: currentCoords.lat,
        lng: currentCoords.lng,
        elev: currentCoords.elev ?? 0,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to share location pin.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleVoicePlayback = (msg: GroupMessage) => {
    const audioBase64 =
      typeof msg.payload?.audioBase64 === 'string' ? msg.payload.audioBase64 : null;
    const mimeType =
      typeof msg.payload?.mimeType === 'string' ? msg.payload.mimeType : 'audio/webm';
    if (!audioBase64) return;

    if (playingMsgId === msg.id && audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
      setPlayingMsgId(null);
      return;
    }

    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }

    const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
    audioPlayerRef.current = audio;
    setPlayingMsgId(msg.id);
    const cleanup = () => {
      setPlayingMsgId((prev) => (prev === msg.id ? null : prev));
      if (audioPlayerRef.current === audio) audioPlayerRef.current = null;
    };
    audio.onended = cleanup;
    audio.onerror = cleanup;
    void audio.play().catch(cleanup);
  };

  const handleSearchRiders = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setLocalError(null);
    try {
      const hits = await onSearchRiders(searchQuery.trim());
      setSearchResults(hits);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Rider search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleAddFriend = async (userId: string) => {
    try {
      await onAddFriend(userId);
      setSentFriendIds((prev) => ({ ...prev, [userId]: true }));
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send friend request.');
    }
  };

  const handleCopyText = async (text: string, which: 'squad' | 'referral' | 'spectator') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'squad') {
        setCopiedSquadCode(true);
        window.setTimeout(() => setCopiedSquadCode(false), 2000);
      } else if (which === 'referral') {
        setCopiedReferral(true);
        window.setTimeout(() => setCopiedReferral(false), 2000);
      } else {
        setCopiedSpectator(true);
        window.setTimeout(() => setCopiedSpectator(false), 2000);
      }
    } catch {
      setLocalError('Clipboard access unavailable.');
    }
  };

  const handleGenerateSpectator = async () => {
    if (!onCreateShareLink) return;
    try {
      const res = await onCreateShareLink();
      if (!res) return;
      const url =
        typeof res === 'string'
          ? res
          : res.shareUrl ||
            res.url ||
            (res.token ? `${window.location.origin}/?share=${encodeURIComponent(res.token)}` : null);
      if (url) {
        setSpectatorLink(url);
        await handleCopyText(url, 'spectator');
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to create spectator link.');
    }
  };

  const meterWidthPct = Math.round(Math.min(100, Math.max(6, micLevel * 100)));

  return (
    <aside
      aria-label="Squad, chat, and radio"
      className="alpine-contain-panel pointer-events-auto fixed inset-x-2 bottom-[4.55rem] z-30 mx-auto max-h-[48vh] max-w-lg overflow-y-auto rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3.5 shadow-xl backdrop-blur-md lg:inset-x-auto lg:bottom-[4.75rem] lg:left-4 lg:top-[4.5rem] lg:mx-0 lg:max-h-none lg:w-[372px]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[var(--color-ink-muted)]" />
          <h2 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]">
            Squad & Radio
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          {session && onOpenAccount && (
            <button
              type="button"
              onClick={onOpenAccount}
              className="touch-target rounded-xl bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              @{session.profile.handle}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close squad drawer"
            className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {!session ? (
        <div className="rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]">
            <Radio className="h-6 w-6" />
          </div>
          <h3 className="mt-3 font-[var(--font-display)] text-xl font-bold text-[var(--color-ink-primary)]">
            Ride Together in Real Time
          </h3>
          <p className="mt-1.5 text-sm text-[var(--color-ink-muted)]">
            Sign in to unlock push-to-talk walkie-talkie radio, live squad chat, meetup pins, and
            opt-in GPS sharing. All features are free.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="touch-target mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 py-3 text-sm font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 hover:opacity-90"
          >
            <UserPlus className="h-4 w-4" />
            <span>Sign In or Create Account</span>
          </button>
        </div>
      ) : (
        <>
          <div
            role="tablist"
            aria-label="Squad sections"
            className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-[var(--color-bg-surface)] p-1"
          >
            {(
              [
                { id: 'chat', label: 'Chat & PTT', ariaLabel: 'Chat & Radio', Icon: MessageSquare },
                { id: 'squad', label: 'Squad', ariaLabel: 'Squad & Friends', Icon: Users },
                { id: 'invite', label: 'Invite', ariaLabel: 'Invite', Icon: Gift },
              ] as const
            ).map(({ id, label, ariaLabel, Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-label={ariaLabel}
                  aria-selected={selected}
                  onClick={() => setActiveTab(id)}
                  className={`touch-target flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors duration-150 ${
                    selected
                      ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                      : 'text-[var(--color-ink-muted)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {(localError || walkieError) && (
            <div
              role="alert"
              className="mb-3 rounded-xl border border-[#B91C1C]/30 bg-[#B91C1C]/10 px-3 py-2 text-xs font-medium text-[#B91C1C]"
            >
              {localError || walkieError}
            </div>
          )}

          {activeTab === 'chat' && (
            <div className="space-y-3">
              {/* Squad selector + Create/Join quick bar */}
              <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Active squad"
                    value={activeGroup?.id ?? ''}
                    onChange={(e) => onSelectGroup(e.target.value)}
                    className="touch-target min-w-0 flex-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 py-2 text-base font-semibold text-[var(--color-ink-primary)] sm:text-sm"
                  >
                    {groups.length === 0 ? (
                      <option value="">No squads yet — create or join</option>
                    ) : (
                      groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} ({g.code})
                        </option>
                      ))
                    )}
                  </select>

                  <button
                    type="button"
                    onClick={() => setSquadPanel((p) => (p === 'create' ? 'none' : 'create'))}
                    aria-label="Create new squad"
                    className={`touch-target flex shrink-0 items-center justify-center rounded-xl px-3 text-xs font-semibold ${
                      squadPanel === 'create'
                        ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                        : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                    }`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSquadPanel((p) => (p === 'join' ? 'none' : 'join'))}
                    className={`touch-target shrink-0 rounded-xl px-3 text-xs font-semibold ${
                      squadPanel === 'join'
                        ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                        : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                    }`}
                  >
                    Join
                  </button>
                </div>

                {squadPanel === 'create' && (
                  <form onSubmit={handleCreateSubmit} className="mt-2 flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={newSquadName}
                      onChange={(e) => setNewSquadName(e.target.value)}
                      placeholder="Squad name (e.g. Bowl Patrol)"
                      className="touch-target min-w-0 flex-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 py-2 text-base text-[var(--color-ink-primary)] sm:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={squadBusy}
                      className="touch-target shrink-0 rounded-xl bg-[var(--color-control-selected-bg)] px-3.5 text-xs font-semibold text-[var(--color-control-selected-fg)]"
                    >
                      Create
                    </button>
                  </form>
                )}

                {squadPanel === 'join' && (
                  <form onSubmit={handleJoinSubmit} className="mt-2 flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      placeholder="6-char squad code"
                      className="tabular-nums touch-target min-w-0 flex-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 py-2 text-base uppercase text-[var(--color-ink-primary)] sm:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={squadBusy}
                      className="touch-target shrink-0 rounded-xl bg-[var(--color-control-selected-bg)] px-3.5 text-xs font-semibold text-[var(--color-control-selected-fg)]"
                    >
                      Join
                    </button>
                  </form>
                )}
              </div>

              {/* Walkie-Talkie Radio Bar inside drawer */}
              {activeGroup && (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onToggleRadio}
                      aria-pressed={radioEnabled}
                      className={`touch-target flex shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold ${
                        radioEnabled
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-muted)]'
                      }`}
                    >
                      <Radio className="h-4 w-4" />
                      <span>{radioEnabled ? 'Radio On' : 'Radio Off'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!radioEnabled}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        onStartTalking();
                      }}
                      onPointerUp={onStopTalking}
                      onPointerCancel={onStopTalking}
                      onPointerLeave={() => {
                        if (isTalking) onStopTalking();
                      }}
                      className={`touch-target relative flex min-w-0 flex-1 select-none touch-none items-center justify-center gap-2 overflow-hidden rounded-xl px-3 text-xs font-semibold disabled:opacity-45 ${
                        isTalking
                          ? 'bg-[var(--color-action-primary-bg)] text-[var(--color-action-primary-fg)]'
                          : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                      }`}
                    >
                      {isTalking && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 left-0 bg-white/20"
                          style={{ width: `${meterWidthPct}%` }}
                        />
                      )}
                      <Mic className="relative h-4 w-4 shrink-0" />
                      <span className="relative truncate">
                        {isTalking
                          ? 'Transmitting...'
                          : incomingSpeaker
                            ? `${incomingSpeaker.senderName} speaking`
                            : 'Hold to Talk (Space)'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Message Feed */}
              {activeGroup ? (
                <>
                  <div className="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
                    {(!groupState?.messages || groupState.messages.length === 0) ? (
                      <p className="py-4 text-center text-xs text-[var(--color-ink-muted)]">
                        No messages yet. Say hello, drop a meetup pin, or hold to talk.
                      </p>
                    ) : (
                      groupState.messages.map((msg) => {
                        const isMine = msg.sender_id === session.profile.id;
                        const lat = typeof msg.payload?.lat === 'number' ? msg.payload.lat : null;
                        const lng = typeof msg.payload?.lng === 'number' ? msg.payload.lng : null;
                        const durationSec =
                          typeof msg.payload?.durationSec === 'number'
                            ? msg.payload.durationSec
                            : null;
                        const hasAudio = typeof msg.payload?.audioBase64 === 'string';
                        const sharedRoute = extractSharedRoute(msg.payload);

                        return (
                          <div
                            key={msg.id}
                            className={`alpine-lazy-row rounded-xl p-2.5 text-xs ${
                              isMine
                                ? 'ml-6 bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                                : 'mr-6 bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--color-ink-muted)]">
                              <span className="font-semibold text-[var(--color-ink-primary)]">
                                {msg.sender_name}
                              </span>
                              <span className="tabular-nums">{formatMessageTime(msg.created_at)}</span>
                            </div>

                            {sharedRoute ? (
                              <div className="mt-1.5 space-y-2 rounded-lg bg-[var(--color-bg-surface)] p-2.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 font-semibold text-[var(--color-ink-primary)]">
                                      <Navigation className="h-3.5 w-3.5 shrink-0 text-[var(--color-action-primary-bg)]" />
                                      <span className="truncate">{sharedRoute.title}</span>
                                    </div>
                                    <div className="mt-0.5 truncate text-[11px] text-[var(--color-ink-muted)]">
                                      {sharedRoute.originLabel} to {sharedRoute.destLabel}
                                    </div>
                                  </div>
                                  {sharedRoute.preset && (
                                    <span className="shrink-0 rounded-md bg-[var(--color-bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold capitalize text-[var(--color-ink-muted)]">
                                      {sharedRoute.preset}
                                    </span>
                                  )}
                                </div>

                                <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                                  {Math.max(1, Math.round(sharedRoute.totalDurationSec / 60))} min ·{' '}
                                  {(sharedRoute.totalDistanceM / 1000).toFixed(1)} km
                                  {typeof sharedRoute.totalVerticalDropM === 'number' &&
                                  sharedRoute.totalVerticalDropM > 0
                                    ? ` · ${Math.round(sharedRoute.totalVerticalDropM)} m vert`
                                    : ''}
                                </div>

                                {onLoadSharedRoute && (
                                  <button
                                    type="button"
                                    onClick={() => onLoadSharedRoute(sharedRoute)}
                                    className="touch-target flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--color-action-primary-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                                  >
                                    <Navigation className="h-3.5 w-3.5" />
                                    <span>Load Route on Map</span>
                                  </button>
                                )}
                              </div>
                            ) : msg.kind === 'pin' && lat !== null && lng !== null ? (
                              <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-[var(--color-bg-surface)] p-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1 font-semibold text-[var(--color-ink-primary)]">
                                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--color-piste-blue)]" />
                                    <span className="truncate">{msg.body}</span>
                                  </div>
                                  <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                                    {lat.toFixed(4)}, {lng.toFixed(4)}
                                  </div>
                                </div>
                                {onRouteToPin && (
                                  <button
                                    type="button"
                                    onClick={() => onRouteToPin({ lat, lng, label: msg.body })}
                                    className="touch-target shrink-0 rounded-lg bg-[var(--color-control-selected-bg)] px-2.5 text-[11px] font-semibold text-[var(--color-control-selected-fg)]"
                                  >
                                    Route Here
                                  </button>
                                )}
                              </div>
                            ) : msg.kind === 'run' ? (
                              <div className="mt-1.5 rounded-lg bg-[var(--color-bg-surface)] p-2">
                                <div className="flex items-center gap-1.5 font-semibold text-[var(--color-ink-primary)]">
                                  <Compass className="h-3.5 w-3.5 text-[var(--color-ops-open)]" />
                                  <span>{msg.body}</span>
                                </div>
                                {typeof msg.payload?.topSpeedKmh === 'number' && (
                                  <div className="tabular-nums mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                                    Top {Math.round(msg.payload.topSpeedKmh)} km/h
                                  </div>
                                )}
                              </div>
                            ) : msg.kind === 'voice' && hasAudio ? (
                              <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-[var(--color-bg-surface)] p-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleToggleVoicePlayback(msg)}
                                  aria-label={
                                    playingMsgId === msg.id
                                      ? 'Pause voice message'
                                      : 'Play voice message'
                                  }
                                  className="touch-target flex items-center gap-2 rounded-lg bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
                                >
                                  {playingMsgId === msg.id ? (
                                    <Pause className="h-3.5 w-3.5" />
                                  ) : (
                                    <Play className="h-3.5 w-3.5" />
                                  )}
                                  <Volume2 className="h-3.5 w-3.5 text-[var(--color-ink-muted)]" />
                                  <span>{playingMsgId === msg.id ? 'Playing' : 'Play Clip'}</span>
                                </button>
                                <span className="tabular-nums pr-2 text-[11px] text-[var(--color-ink-muted)]">
                                  {durationSec ? `${durationSec.toFixed(1)}s` : 'Audio'}
                                </span>
                              </div>
                            ) : (
                              <p className="mt-1 text-sm text-[var(--color-ink-primary)]">
                                {msg.body}
                              </p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Composer */}
                  <form onSubmit={handleSendText} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={sending}
                      onClick={handleDropLocationPin}
                      aria-label="Pin Location"
                      title="Share current location pin"
                      className="touch-target flex shrink-0 items-center justify-center rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
                    >
                      <MapPin className="h-4 w-4" />
                    </button>

                    <input
                      type="text"
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      placeholder="Message squad..."
                      className="touch-target min-w-0 flex-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
                    />

                    <button
                      type="submit"
                      disabled={sending || !messageInput.trim()}
                      aria-label="Send message"
                      className="touch-target flex shrink-0 items-center justify-center rounded-xl bg-[var(--color-action-primary-bg)] px-3.5 text-[var(--color-action-primary-fg)] disabled:opacity-45"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                </>
              ) : (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-4 text-center text-xs text-[var(--color-ink-muted)]">
                  Create a squad or enter a 6-character code above to start chatting.
                </div>
              )}
            </div>
          )}

          {activeTab === 'squad' && (
            <div className="space-y-3">
              {/* Opt-In Live GPS Sharing */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--color-ink-primary)]">
                    <ShieldCheck className="h-4 w-4 text-[var(--color-ink-muted)]" />
                    <span>Live GPS Sharing</span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                    {sharingLocation
                      ? 'Visible to your active squad.'
                      : 'Off by default. Share only when riding together.'}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={sharingLocation}
                  disabled={!activeGroup}
                  onClick={() => void onToggleSharing(!sharingLocation)}
                  className={`touch-target shrink-0 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-45 ${
                    sharingLocation
                      ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                      : 'border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                  }`}
                >
                  {sharingLocation ? 'On' : 'Off'}
                </button>
              </div>

              {/* Squad Map Overlays: Auto-Route & Track Heatmap */}
              {(onToggleSquadAutoRoutes || onToggleSquadHeatmap) && (
                <div className="space-y-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                  <h3 className="text-xs font-semibold text-[var(--color-ink-muted)]">
                    Squad Map Overlays
                  </h3>

                  {onToggleSquadAutoRoutes && (
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--color-bg-elevated)] p-2.5">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--color-ink-primary)]">
                          Auto-Route to Squad
                        </div>
                        <div className="text-[11px] text-[var(--color-ink-muted)]">
                          {showSquadAutoRoutes
                            ? squadRoutes.length > 0
                              ? `Drawing live routes to ${squadRoutes.length} rider${squadRoutes.length === 1 ? '' : 's'}`
                              : 'Waiting for teammates to share GPS'
                            : 'Draw potential routes to active riders'}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={showSquadAutoRoutes}
                        data-testid="squad-auto-routes-switch"
                        onClick={onToggleSquadAutoRoutes}
                        className={`touch-target shrink-0 rounded-xl px-3 text-xs font-semibold ${
                          showSquadAutoRoutes
                            ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                            : 'border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                        }`}
                      >
                        {showSquadAutoRoutes ? 'On' : 'Off'}
                      </button>
                    </div>
                  )}

                  {onToggleSquadHeatmap && (
                    <div className="space-y-2 rounded-xl bg-[var(--color-bg-elevated)] p-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--color-ink-primary)]">
                            Squad Track Heatmap
                          </div>
                          <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                            {heatmapCrumbCount} track point{heatmapCrumbCount === 1 ? '' : 's'}
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={showSquadHeatmap}
                          data-testid="squad-heatmap-switch"
                          onClick={onToggleSquadHeatmap}
                          className={`touch-target shrink-0 rounded-xl px-3 text-xs font-semibold ${
                            showSquadHeatmap
                              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                              : 'border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                          }`}
                        >
                          {showSquadHeatmap ? 'On' : 'Off'}
                        </button>
                      </div>

                      {showSquadHeatmap && onSelectHeatmapFilter && (groupState?.members.length ?? 0) > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          <button
                            type="button"
                            onClick={() => onSelectHeatmapFilter(null)}
                            className={`min-h-[36px] rounded-lg px-2.5 text-[11px] font-semibold ${
                              heatmapFilterUserId === null
                                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                            }`}
                          >
                            All Squad
                          </button>
                          {(groupState?.members ?? []).map((m) => (
                            <button
                              key={m.user_id}
                              type="button"
                              onClick={() => onSelectHeatmapFilter(m.user_id)}
                              className={`min-h-[36px] rounded-lg px-2.5 text-[11px] font-semibold ${
                                heatmapFilterUserId === m.user_id
                                  ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                                  : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                              }`}
                            >
                              {(m.display_name || m.handle || 'Rider').split(/\s+/)[0]}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Active Squad Members */}
              {activeGroup && (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                  <h3 className="text-xs font-semibold text-[var(--color-ink-muted)]">
                    Squad Members ({groupState?.members.length ?? 0})
                  </h3>

                  <ul className="mt-2 space-y-2">
                    {(groupState?.members ?? []).map((member) => {
                      const isSelf = member.user_id === session.profile.id;
                      const hasCoords = member.lat !== null && member.lng !== null;
                      const memberRoute = squadRoutes.find((r) => r.memberId === member.user_id);
                      return (
                        <li
                          key={member.user_id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-elevated)] p-2.5"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-[var(--color-ink-primary)]">
                              {member.display_name || member.handle || 'Rider'}
                              {isSelf ? ' (You)' : ''}
                            </div>
                            <div className="tabular-nums text-xs text-[var(--color-ink-muted)]">
                              {member.sharing_location
                                ? `${member.activity_label || 'Riding'} · ${Math.round(member.speed_kmh)} km/h`
                                : 'Location hidden'}
                              {memberRoute ? ` · ${memberRoute.etaMin}m route` : ''}
                            </div>
                          </div>

                          {!isSelf && hasCoords && (
                            <div className="flex shrink-0 items-center gap-1">
                              {memberRoute && onNavigateSquadRoute && (
                                <button
                                  type="button"
                                  onClick={() => onNavigateSquadRoute(member.user_id)}
                                  aria-label={`Navigate route to ${member.display_name || 'rider'}`}
                                  className="touch-target flex items-center gap-1 rounded-lg bg-[var(--color-action-primary-bg)] px-2.5 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                                >
                                  <Navigation className="h-3.5 w-3.5" />
                                  <span>Go</span>
                                </button>
                              )}
                              {onFocusMember && (
                                <button
                                  type="button"
                                  onClick={() => onFocusMember(member)}
                                  aria-label={`Center map on ${member.display_name || 'rider'}`}
                                  className="touch-target flex items-center justify-center rounded-lg bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                                >
                                  <LocateFixed className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {onInterceptMember && (
                                <button
                                  type="button"
                                  onClick={() => onInterceptMember(member)}
                                  aria-label={`Intercept ${member.display_name || 'rider'}`}
                                  className="touch-target flex items-center gap-1 rounded-lg bg-[var(--color-control-selected-bg)] px-2.5 text-xs font-semibold text-[var(--color-control-selected-fg)]"
                                >
                                  <GitMerge className="h-3.5 w-3.5" />
                                  <span>Intercept</span>
                                </button>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {/* Meetup Pins */}
              {groupState && groupState.meetup_pins.length > 0 && (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                  <h3 className="text-xs font-semibold text-[var(--color-ink-muted)]">
                    Meetup Pins ({groupState.meetup_pins.length})
                  </h3>
                  <ul className="mt-2 space-y-1.5">
                    {groupState.meetup_pins.map((pin: MeetupPinRow) => (
                      <li
                        key={pin.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-elevated)] p-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[var(--color-ink-primary)]">
                            {pin.label}
                          </div>
                          <div className="text-[11px] text-[var(--color-ink-muted)]">
                            By {pin.created_by_name}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {onRouteToPin && (
                            <button
                              type="button"
                              onClick={() =>
                                onRouteToPin({ lat: pin.lat, lng: pin.lng, label: pin.label })
                              }
                              aria-label={`Route to ${pin.label}`}
                              className="touch-target rounded-lg bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {onRemoveMeetupPin && (
                            <button
                              type="button"
                              onClick={() => void onRemoveMeetupPin(pin.id)}
                              aria-label={`Remove ${pin.label}`}
                              className="touch-target rounded-lg bg-[var(--color-bg-surface)] px-2.5 text-xs text-[var(--color-ink-muted)]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Friend Search */}
              <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                <h3 className="text-xs font-semibold text-[var(--color-ink-muted)]">
                  Find Riders (@handle or name)
                </h3>
                <form onSubmit={handleSearchRiders} className="mt-2 flex gap-1.5">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search @handle or name"
                    className="touch-target min-w-0 flex-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 py-2 text-base text-[var(--color-ink-primary)] sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={searching}
                    aria-label="Search riders"
                    className="touch-target flex shrink-0 items-center justify-center rounded-xl bg-[var(--color-control-selected-bg)] px-3 text-[var(--color-control-selected-fg)]"
                  >
                    <Search className="h-4 w-4" />
                  </button>
                </form>

                {searchResults.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {searchResults.map((hit) => (
                      <li
                        key={hit.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-elevated)] p-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[var(--color-ink-primary)]">
                            {hit.display_name}
                          </div>
                          <div className="text-[11px] text-[var(--color-ink-muted)]">
                            @{hit.handle}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(sentFriendIds[hit.id])}
                          onClick={() => void handleAddFriend(hit.id)}
                          className="touch-target shrink-0 rounded-lg bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)] disabled:opacity-50"
                        >
                          {sentFriendIds[hit.id] ? 'Requested' : 'Add'}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Pending Friend Requests */}
              {pendingIncoming.length > 0 && (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                  <h3 className="text-xs font-semibold text-[var(--color-ink-muted)]">
                    Friend Requests ({pendingIncoming.length})
                  </h3>
                  <ul className="mt-2 space-y-1.5">
                    {pendingIncoming.map((req) => (
                      <li
                        key={req.friendship_id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-elevated)] p-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[var(--color-ink-primary)]">
                            {req.friend.display_name}
                          </div>
                          <div className="text-[11px] text-[var(--color-ink-muted)]">
                            @{req.friend.handle}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => void onRespondFriend(req.friendship_id, true)}
                            className="touch-target rounded-lg bg-[var(--color-control-selected-bg)] px-2.5 text-xs font-semibold text-[var(--color-control-selected-fg)]"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => void onRespondFriend(req.friendship_id, false)}
                            className="touch-target rounded-lg bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-muted)]"
                          >
                            Decline
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Accepted Friends */}
              <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                <h3 className="text-xs font-semibold text-[var(--color-ink-muted)]">
                  Friends ({acceptedFriends.length})
                </h3>
                {acceptedFriends.length === 0 ? (
                  <p className="mt-1.5 text-xs text-[var(--color-ink-muted)]">
                    No mountain friends yet. Search by @handle or share your invite code.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {acceptedFriends.map((entry) => (
                      <li
                        key={entry.friendship_id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-elevated)] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <UserCheck className="h-3.5 w-3.5 shrink-0 text-[var(--color-ops-open)]" />
                          <span className="truncate font-semibold text-[var(--color-ink-primary)]">
                            {entry.friend.display_name}
                          </span>
                          <span className="text-[var(--color-ink-muted)]">
                            @{entry.friend.handle}
                          </span>
                        </div>
                        <span className="shrink-0 text-[11px] text-[var(--color-ink-muted)]">
                          {entry.friend.last_mountain_name ?? entry.friend.skill_level}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Zero-Install Spectator Link */}
              {onCreateShareLink && (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                  <button
                    type="button"
                    onClick={handleGenerateSpectator}
                    className="touch-target flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-bg-elevated)] px-3.5 py-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>
                      {copiedSpectator
                        ? 'Spectator Link Copied'
                        : 'Generate Zero-Install Spectator Link'}
                    </span>
                  </button>
                  {spectatorLink && (
                    <p className="mt-1.5 truncate text-[11px] text-[var(--color-ink-muted)]">
                      {spectatorLink}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'invite' && (
            <div className="space-y-3">
              {activeGroup && (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3.5">
                  <div className="text-xs font-semibold text-[var(--color-ink-muted)]">
                    Active Squad Code · {activeGroup.name}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="tabular-nums text-2xl font-bold tracking-wider text-[var(--color-ink-primary)]">
                      {activeGroup.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(activeGroup.code, 'squad')}
                      className="touch-target flex items-center gap-1.5 rounded-xl bg-[var(--color-bg-elevated)] px-3.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                    >
                      {copiedSquadCode ? (
                        <Check className="h-4 w-4 text-[var(--color-ops-open)]" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                      <span>{copiedSquadCode ? 'Copied' : 'Copy Code'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--color-ink-muted)]">
                    Personal Referral Code
                  </span>
                  <span className="rounded-lg bg-[var(--color-bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                    All Pro Features Free
                  </span>
                </div>

                <div className="tabular-nums mt-1.5 text-xl font-bold tracking-wider text-[var(--color-ink-primary)]">
                  {session.profile.referral_code}
                </div>
                <p className="mt-1 truncate text-xs text-[var(--color-ink-muted)]">
                  {`${typeof window !== 'undefined' ? window.location.origin : ''}/?ref=${session.profile.referral_code}`}
                </p>

                <div className="mt-3 grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        `${window.location.origin}/?ref=${encodeURIComponent(session.profile.referral_code)}`,
                        'referral',
                      )
                    }
                    className="touch-target flex items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                  >
                    {copiedReferral ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedReferral ? 'Invite Link Copied' : 'Copy Invite Link'}</span>
                  </button>

                  {onOpenAccount && (
                    <button
                      type="button"
                      onClick={onOpenAccount}
                      className="touch-target flex items-center justify-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-4 text-xs font-semibold text-[var(--color-ink-primary)]"
                    >
                      <Lock className="h-4 w-4" />
                      <span>Open QR Code & Account Settings</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
