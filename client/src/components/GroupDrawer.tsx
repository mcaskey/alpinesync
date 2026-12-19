import { useMemo, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Check,
  Copy,
  ExternalLink,
  GitMerge,
  LocateFixed,
  Lock,
  MapPin,
  Navigation,
  Pause,
  Play,
  Radio,
  Share2,
  ShieldAlert,
  Square,
  Trash2,
  Users,
  Watch,
  X,
} from 'lucide-react';
import {
  aggregateSeasonStats,
  type BatteryEstimate,
  type GroupMember,
  type MeetupPin,
  type ResortGraph,
  type RouteResult,
  type RunLog,
  type ShareSession,
  type TrackPoint,
} from '@alpinesync/core';
import { formatDistance, formatElevation, formatSpeed, type UnitSystem } from '../lib/units';
import { RunProfileSparkline } from './RunProfileSparkline';

export type GpsSourceMode = 'node' | 'device';

interface GroupDrawerProps {
  open: boolean;
  graph: ResortGraph;
  unitSystem: UnitSystem;
  groupCode: string;
  riderName: string;
  sharingActive: boolean;
  gpsSource: GpsSourceMode;
  gpsError: string | null;
  originNodeId: string;
  members: GroupMember[];
  meetupPins: MeetupPin[];
  activeRoute: RouteResult | null;
  activeStepIndex: number;
  isRecording: boolean;
  liveSummary: {
    verticalM: number;
    distanceM: number;
    topSpeedKmh: number;
    runsCount: number;
    liftsCount: number;
  };
  batteryEstimate: BatteryEstimate;
  savedRuns: RunLog[];
  replayRun: RunLog | null;
  replayIndex: number;
  isReplaying: boolean;
  onClose: () => void;
  onToggleSharing: (nextActive: boolean) => Promise<void>;
  onJoinOrCreateGroup: (nextCode: string, nextRiderName: string) => Promise<void>;
  onChangeGpsSource: (mode: GpsSourceMode) => void;
  onChangeOriginNode: (nodeId: string) => void;
  onFocusMember: (member: GroupMember) => void;
  onRouteToNode: (nodeId: string) => void;
  onInterceptFriend: (friendId: string) => void;
  onCreateMeetupPin: (nodeId: string, label: string, note: string) => Promise<void>;
  onDeleteMeetupPin: (pinId: string) => Promise<void>;
  onCreateShareLink: () => Promise<ShareSession | null>;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onSelectReplayRun: (run: RunLog | null) => void;
  onSetReplayIndex: (index: number) => void;
  onToggleReplayPlay: () => void;
  onDeleteRun: (id: string) => void;
  onOpenSos: () => void;
}

export function GroupDrawer({
  open,
  graph,
  unitSystem,
  groupCode,
  riderName,
  sharingActive,
  gpsSource,
  gpsError,
  originNodeId,
  members,
  meetupPins,
  activeRoute,
  activeStepIndex,
  isRecording,
  liveSummary,
  batteryEstimate,
  savedRuns,
  replayRun,
  replayIndex,
  isReplaying,
  onClose,
  onToggleSharing,
  onJoinOrCreateGroup,
  onChangeGpsSource,
  onChangeOriginNode,
  onFocusMember,
  onRouteToNode,
  onInterceptFriend,
  onCreateMeetupPin,
  onDeleteMeetupPin,
  onCreateShareLink,
  onStartRecording,
  onStopRecording,
  onSelectReplayRun,
  onSetReplayIndex,
  onToggleReplayPlay,
  onDeleteRun,
  onOpenSos,
}: GroupDrawerProps) {
  const [subTab, setSubTab] = useState<'friends' | 'meetup' | 'recorder'>('friends');
  const [pinNodeId, setPinNodeId] = useState(() => graph.pois[0]?.nodeId ?? graph.nodes[0]?.id ?? '');
  const [pinLabel, setPinLabel] = useState('Lunch Meetup');
  const [pinNote, setPinNote] = useState('Table outside in the sun');
  const [pinSaving, setPinSaving] = useState(false);

  const [groupInput, setGroupInput] = useState(groupCode);
  const [nameInput, setNameInput] = useState(riderName);
  const [joiningGroup, setJoiningGroup] = useState(false);
  const [privacyBusy, setPrivacyBusy] = useState(false);

  const [shareSession, setShareSession] = useState<ShareSession | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const [watchMode, setWatchMode] = useState<'turn' | 'radar' | 'vertical'>('turn');

  const seasonStats = useMemo(() => aggregateSeasonStats(savedRuns), [savedRuns]);

  if (!open) return null;

  const handlePrivacySwitch = async () => {
    setPrivacyBusy(true);
    try {
      await onToggleSharing(!sharingActive);
    } finally {
      setPrivacyBusy(false);
    }
  };

  const handleGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCode = groupInput.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!cleanedCode) return;
    setJoiningGroup(true);
    try {
      await onJoinOrCreateGroup(cleanedCode, nameInput.trim() || 'Rider');
      setGroupInput(cleanedCode);
      setShareSession(null);
    } finally {
      setJoiningGroup(false);
    }
  };

  const handleMeetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNode = pinNodeId || graph.nodes[0]?.id || '';
    if (!targetNode || !pinLabel.trim()) return;
    setPinSaving(true);
    try {
      await onCreateMeetupPin(targetNode, pinLabel.trim(), pinNote.trim());
    } finally {
      setPinSaving(false);
    }
  };

  const handleGenerateShare = async () => {
    setShareLoading(true);
    try {
      const session = await onCreateShareLink();
      if (session) setShareSession(session);
    } finally {
      setShareLoading(false);
    }
  };

  const shareUrl = shareSession ? `${window.location.origin}${shareSession.urlPath}` : '';

  const handleCopyShare = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const displayReplayRun = replayRun ?? savedRuns[0] ?? null;
  const activeTrack: TrackPoint[] = displayReplayRun?.track ?? [];
  const effectiveReplayIndex = replayRun ? replayIndex : 0;
  const currentPoint = activeTrack[effectiveReplayIndex] ?? activeTrack[0];

  const activeWatchStep =
    activeRoute && activeRoute.found ? activeRoute.steps[activeStepIndex] : null;
  const radarFriend = members.find((m) => m.id !== 'user-self') ?? members[0] ?? null;
  const displayVerticalM =
    liveSummary.verticalM > 0 ? liveSummary.verticalM : seasonStats.totalVerticalM;

  return (
    <aside
      aria-label="Group and run recorder"
      className="pointer-events-auto fixed inset-x-2 bottom-[4.55rem] z-30 mx-auto max-h-[46vh] max-w-lg overflow-y-auto rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3.5 shadow-xl backdrop-blur-md lg:inset-x-auto lg:bottom-[4.75rem] lg:left-4 lg:top-[4.5rem] lg:mx-0 lg:max-h-none lg:w-[372px]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[var(--color-ink-muted)]" />
          <div>
            <h2 className="font-[var(--font-display)] text-2xl font-bold leading-none text-[var(--color-ink-primary)]">
              Group {groupCode}
            </h2>
            <p className="text-xs text-[var(--color-ink-muted)]">{members.length} riders active</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close group drawer"
          className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Sub-navigation */}
      <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--color-bg-surface)] p-1">
        {[
          { id: 'friends' as const, label: 'Riders' },
          { id: 'meetup' as const, label: 'Meet & Share' },
          { id: 'recorder' as const, label: 'Run Log' },
        ].map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`touch-target rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
                active
                  ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                  : 'text-[var(--color-ink-muted)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Riders Tab */}
      {subTab === 'friends' && (
        <div className="space-y-3">
          {/* Session Privacy, Group Switcher & GPS Source Card */}
          <div className="space-y-3 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                  {sharingActive ? (
                    <Radio className="h-3.5 w-3.5 text-[var(--color-ops-open)]" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 text-[var(--color-ink-muted)]" />
                  )}
                  <span>Opt-In Live Location Sharing</span>
                </div>
                <div className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                  {sharingActive
                    ? 'Sharing Live · Auto-expires 17:00'
                    : 'Sharing Off (Private)'}
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={sharingActive}
                aria-label="Toggle live location sharing"
                disabled={privacyBusy}
                onClick={handlePrivacySwitch}
                className={`touch-target shrink-0 rounded-xl px-3 text-xs font-semibold transition-colors duration-150 ${
                  sharingActive
                    ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                    : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                }`}
              >
                {sharingActive ? 'Turn Off' : 'Share Live'}
              </button>
            </div>

            {/* Join / Create Custom Group Code */}
            <form onSubmit={handleGroupSubmit} className="space-y-2 border-t border-[var(--color-border-whisper)] pt-2.5">
              <div className="text-xs font-semibold text-[var(--color-ink-primary)]">
                Join or Create Group Session
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={groupInput}
                  onChange={(e) => setGroupInput(e.target.value)}
                  placeholder="Group code (e.g. ALPINE-2026)"
                  aria-label="Group session code"
                  className="min-h-[48px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-base font-medium uppercase text-[var(--color-ink-primary)] sm:text-sm"
                />
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Your display name"
                  aria-label="Your rider display name"
                  className="min-h-[48px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={joiningGroup}
                className="touch-target w-full rounded-xl bg-[var(--color-control-selected-bg)] px-3 text-xs font-semibold text-[var(--color-control-selected-fg)]"
              >
                {joiningGroup ? 'Switching Group...' : 'Join or Create Group'}
              </button>
            </form>

            {/* My GPS Position Source */}
            <div className="space-y-2 border-t border-[var(--color-border-whisper)] pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                  <LocateFixed className="h-3.5 w-3.5 text-[var(--color-ink-muted)]" />
                  <span>My GPS Position Source</span>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--color-bg-elevated)] p-1">
                <button
                  type="button"
                  onClick={() => onChangeGpsSource('node')}
                  className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
                    gpsSource === 'node'
                      ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                      : 'text-[var(--color-ink-muted)]'
                  }`}
                >
                  Mountain Node Picker
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGpsSource('device')}
                  className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
                    gpsSource === 'device'
                      ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                      : 'text-[var(--color-ink-muted)]'
                  }`}
                >
                  Live Device GPS
                </button>
              </div>

              {gpsSource === 'node' ? (
                <select
                  value={originNodeId}
                  onChange={(e) => onChangeOriginNode(e.target.value)}
                  aria-label="My mountain node position"
                  className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
                >
                  {graph.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} · {n.sector} ({formatElevation(n.elevationM, unitSystem)})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="rounded-xl bg-[var(--color-bg-elevated)] px-3 py-2 text-xs text-[var(--color-ink-muted)]">
                  {gpsError
                    ? gpsError
                    : 'Watching live device GPS coordinates for mountain snapping and SOS.'}
                </p>
              )}
            </div>
          </div>

          {/* Active Riders */}
          <div className="space-y-2.5">
            {members.map((member) => (
              <div
                key={member.id}
                className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onFocusMember(member)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-control-selected-bg)] text-xs font-bold text-[var(--color-control-selected-fg)]">
                      {member.initials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--color-ink-primary)]">
                          {member.name}
                        </span>
                        <span className="tabular-nums text-xs text-[var(--color-ink-muted)]">
                          {formatElevation(member.elevationM, unitSystem)} ·{' '}
                          {formatSpeed(member.heading.speedKmh, unitSystem)}
                        </span>
                      </div>
                      <div className="truncate text-xs text-[var(--color-ink-muted)]">
                        {member.heading.summary}
                      </div>
                    </div>
                  </button>

                  <span className="tabular-nums shrink-0 rounded-md bg-[var(--color-bg-elevated)] px-2 py-1 text-xs font-medium text-[var(--color-ink-muted)]">
                    {member.batteryPct}%
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onRouteToNode(member.nearestNodeId)}
                    className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>Route</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onInterceptFriend(member.id)}
                    className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                  >
                    <GitMerge className="h-3.5 w-3.5" />
                    <span>Intercept</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Meet & Share Tab */}
      {subTab === 'meetup' && (
        <div className="space-y-4">
          <form
            onSubmit={handleMeetupSubmit}
            className="space-y-2.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-ink-primary)]">
              <MapPin className="h-4 w-4 text-[var(--color-ink-muted)]" />
              <span>Drop Smart Meetup Pin</span>
            </div>

            <select
              value={pinNodeId || graph.nodes[0]?.id || ''}
              onChange={(e) => setPinNodeId(e.target.value)}
              aria-label="Meetup location"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
            >
              {graph.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} · {n.sector} ({formatElevation(n.elevationM, unitSystem)})
                </option>
              ))}
            </select>

            <input
              type="text"
              value={pinLabel}
              onChange={(e) => setPinLabel(e.target.value)}
              placeholder="Pin label (e.g. Lunch Meetup)"
              aria-label="Meetup pin label"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
            />

            <input
              type="text"
              value={pinNote}
              onChange={(e) => setPinNote(e.target.value)}
              placeholder="Optional note"
              aria-label="Meetup pin note"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
            />

            <button
              type="submit"
              disabled={pinSaving}
              className="touch-target flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 text-sm font-semibold text-[var(--color-action-primary-fg)]"
            >
              <MapPin className="h-4 w-4" />
              <span>{pinSaving ? 'Posting...' : 'Meet Here'}</span>
            </button>
          </form>

          {meetupPins.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[var(--color-ink-muted)]">
                Active Meetup Pins
              </div>
              {meetupPins.map((pin) => (
                <div
                  key={pin.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-[var(--color-ink-primary)]">
                      {pin.label}
                    </div>
                    <div className="tabular-nums truncate text-xs text-[var(--color-ink-muted)]">
                      {pin.createdBy} · {pin.note || 'Meetup spot'} ·{' '}
                      {formatElevation(pin.elevationM, unitSystem)}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRouteToNode(pin.nodeId)}
                      className="touch-target rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
                    >
                      Route
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMeetupPin(pin.id)}
                      aria-label={`Clear meetup ${pin.label}`}
                      className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-elevated)] text-[var(--color-ink-muted)] hover:text-[var(--color-ops-alert)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Zero-Install Web Share Link */}
          <div className="space-y-2.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-ink-primary)]">
              <Share2 className="h-4 w-4 text-[var(--color-ink-muted)]" />
              <span>Zero-Install Spectator Link</span>
            </div>
            <p className="text-xs text-[var(--color-ink-muted)]">
              Share live mountain positions and let non-skiing family suggest a lunch meetup in any browser.
            </p>

            {!shareSession ? (
              <button
                type="button"
                onClick={handleGenerateShare}
                disabled={shareLoading}
                className="touch-target flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-control-selected-bg)] px-4 text-sm font-semibold text-[var(--color-control-selected-fg)]"
              >
                <Share2 className="h-4 w-4" />
                <span>{shareLoading ? 'Creating Link...' : 'Generate Share Link'}</span>
              </button>
            ) : (
              <div className="space-y-2">
                <div className="tabular-nums truncate rounded-lg bg-[var(--color-bg-elevated)] px-3 py-2 text-xs text-[var(--color-ink-primary)]">
                  {shareUrl}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyShare}
                    className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    {copiedShare ? (
                      <Check className="h-4 w-4 text-[var(--color-ops-open)]" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    <span>{copiedShare ? 'Copied' : 'Copy Link'}</span>
                  </button>
                  <a
                    href={shareSession.urlPath}
                    target="_blank"
                    rel="noreferrer"
                    className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-control-selected-bg)] px-3 text-xs font-semibold text-[var(--color-control-selected-fg)]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Open Spectator</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Run Log & 3D Replay Tab */}
      {subTab === 'recorder' && (
        <div className="space-y-3">
          {/* Season Stats Summary Strip */}
          <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--color-ink-primary)]">
                Season Summary
              </span>
              <span className="tabular-nums text-xs text-[var(--color-ink-muted)]">
                {seasonStats.daysCount} ski {seasonStats.daysCount === 1 ? 'day' : 'days'} ·{' '}
                {seasonStats.resortsCount} {seasonStats.resortsCount === 1 ? 'resort' : 'resorts'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
                <div className="text-[11px] text-[var(--color-ink-muted)]">Season Vertical</div>
                <div className="tabular-nums text-sm font-bold text-[var(--color-ink-primary)]">
                  {formatElevation(seasonStats.totalVerticalM, unitSystem)}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
                <div className="text-[11px] text-[var(--color-ink-muted)]">Top Speed</div>
                <div className="tabular-nums text-sm font-bold text-[var(--color-ink-primary)]">
                  {formatSpeed(seasonStats.topSpeedKmh, unitSystem)}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
                <div className="text-[11px] text-[var(--color-ink-muted)]">Total Runs</div>
                <div className="tabular-nums text-sm font-bold text-[var(--color-ink-primary)]">
                  {seasonStats.totalRuns}
                </div>
              </div>
            </div>
          </div>

          {/* Passive Recorder Card */}
          <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[var(--color-ink-muted)]" />
                <span className="text-sm font-semibold text-[var(--color-ink-primary)]">
                  Passive Run Recorder
                </span>
              </div>
              <span className="tabular-nums flex items-center gap-1 text-xs font-medium text-[var(--color-ops-open)]">
                <BatteryCharging className="h-3.5 w-3.5" />
                {batteryEstimate.sixHourDrainPct}% / 6h
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
                <div className="text-[11px] text-[var(--color-ink-muted)]">Vertical</div>
                <div className="tabular-nums text-sm font-bold text-[var(--color-ink-primary)]">
                  {formatElevation(liveSummary.verticalM, unitSystem)}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
                <div className="text-[11px] text-[var(--color-ink-muted)]">Runs</div>
                <div className="tabular-nums text-sm font-bold text-[var(--color-ink-primary)]">
                  {liveSummary.runsCount}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
                <div className="text-[11px] text-[var(--color-ink-muted)]">Top Speed</div>
                <div className="tabular-nums text-sm font-bold text-[var(--color-ink-primary)]">
                  {formatSpeed(liveSummary.topSpeedKmh, unitSystem)}
                </div>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between text-xs text-[var(--color-ink-muted)]">
              <span>Adaptive GPS: {batteryEstimate.currentPollingSec}s interval</span>
              <span>{batteryEstimate.withinBudget ? 'Under 15% 6h budget' : 'High rate'}</span>
            </div>

            <button
              type="button"
              onClick={isRecording ? onStopRecording : onStartRecording}
              className={`touch-target mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold ${
                isRecording
                  ? 'bg-[var(--color-ops-alert)] text-white'
                  : 'bg-[var(--color-action-primary-bg)] text-[var(--color-action-primary-fg)]'
              }`}
            >
              {isRecording ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{isRecording ? 'Stop & Save Run' : 'Start Passive Recording'}</span>
            </button>
          </div>

          {/* 3D Run Replay & Bespoke SVG Elevation/Speed Scrubber */}
          {displayReplayRun && activeTrack.length > 0 && (
            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[var(--color-ink-primary)]">
                  3D Run Replay &amp; Elevation Profile
                </span>
                {replayRun && (
                  <button
                    type="button"
                    onClick={() => onSelectReplayRun(null)}
                    className="min-h-[36px] rounded-lg bg-[var(--color-bg-elevated)] px-2.5 text-xs font-medium text-[var(--color-ink-primary)]"
                  >
                    Hide Map Trace
                  </button>
                )}
              </div>

              {currentPoint && (
                <div className="tabular-nums mt-1.5 flex items-center justify-between text-xs text-[var(--color-ink-muted)]">
                  <span>Elev {formatElevation(currentPoint.elevationM, unitSystem)}</span>
                  <span>{formatSpeed(currentPoint.speedKmh, unitSystem)}</span>
                  <span>
                    Point {effectiveReplayIndex + 1} of {activeTrack.length}
                  </span>
                </div>
              )}

              <RunProfileSparkline
                track={activeTrack}
                activeIndex={effectiveReplayIndex}
                unitSystem={unitSystem}
                onScrubIndex={(idx) => {
                  if (!replayRun || replayRun.id !== displayReplayRun.id) {
                    onSelectReplayRun(displayReplayRun);
                  }
                  onSetReplayIndex(idx);
                }}
              />

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!replayRun || replayRun.id !== displayReplayRun.id) {
                      onSelectReplayRun(displayReplayRun);
                      onSetReplayIndex(0);
                    }
                    onToggleReplayPlay();
                  }}
                  aria-label={isReplaying ? 'Pause 3D replay' : 'Play 3D replay'}
                  className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]"
                >
                  {isReplaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, activeTrack.length - 1)}
                  value={effectiveReplayIndex}
                  onChange={(e) => {
                    if (!replayRun || replayRun.id !== displayReplayRun.id) {
                      onSelectReplayRun(displayReplayRun);
                    }
                    onSetReplayIndex(Number(e.target.value));
                  }}
                  aria-label="Run replay timeline"
                  className="h-2 flex-1 accent-[var(--color-action-primary-bg)]"
                />
              </div>
            </div>
          )}

          {/* Saved Runs */}
          {savedRuns.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[var(--color-ink-muted)]">
                Saved Runs
              </div>
              {savedRuns.map((run) => (
                <div
                  key={run.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectReplayRun(run);
                      onSetReplayIndex(0);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="tabular-nums text-sm font-semibold text-[var(--color-ink-primary)]">
                      {formatElevation(run.verticalM, unitSystem)} vertical ·{' '}
                      {formatSpeed(run.topSpeedKmh, unitSystem)}
                    </div>
                    <div className="tabular-nums text-xs text-[var(--color-ink-muted)]">
                      {run.runsCount} runs · {formatDistance(run.distanceM, unitSystem)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRun(run.id)}
                    aria-label="Delete saved run"
                    className="touch-target flex items-center justify-center rounded-xl text-[var(--color-ink-muted)] hover:text-[var(--color-ops-alert)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Interactive 3-Mode Watch Companion */}
          <div className="space-y-2.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Watch className="h-4 w-4 text-[var(--color-ink-muted)]" />
                <span className="text-xs font-semibold text-[var(--color-ink-primary)]">
                  Watch Companion
                </span>
              </div>
              <span className="text-[11px] text-[var(--color-ink-muted)]">Wrist Glance</span>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--color-bg-elevated)] p-1">
              {(
                [
                  { id: 'turn', label: 'Next Turn' },
                  { id: 'radar', label: 'Friend Radar' },
                  { id: 'vertical', label: 'Wrist SOS' },
                ] as const
              ).map((m) => {
                const active = watchMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setWatchMode(m.id)}
                    className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                        : 'text-[var(--color-ink-muted)]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl bg-[#101418] p-3 text-[#F4F6F9]">
              {watchMode === 'turn' && (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] opacity-70">
                      {activeWatchStep
                        ? activeWatchStep.pisteMarkerRange || 'Active Route Step'
                        : graph.summary.name}
                    </div>
                    <div className="mt-0.5 truncate font-[var(--font-display)] text-base font-bold">
                      {activeWatchStep
                        ? activeWatchStep.instruction
                        : 'Select destination to mirror turns'}
                    </div>
                  </div>
                  <div className="tabular-nums shrink-0 text-right text-xs">
                    <div className="font-bold">
                      {formatElevation(graph.summary.summitElevationM, unitSystem)}
                    </div>
                    <div className="opacity-70">Summit</div>
                  </div>
                </div>
              )}

              {watchMode === 'radar' && (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] opacity-70">
                      {radarFriend ? radarFriend.name : 'No active riders'}
                    </div>
                    <div className="mt-0.5 truncate font-[var(--font-display)] text-base font-bold">
                      {radarFriend ? radarFriend.heading.summary : 'Waiting for group sync'}
                    </div>
                  </div>
                  <div className="tabular-nums shrink-0 text-right text-xs">
                    <div className="font-bold">{radarFriend?.heading.etaMin ?? 4}m ETA</div>
                    <div className="opacity-70">
                      {radarFriend
                        ? formatElevation(radarFriend.elevationM, unitSystem)
                        : ''}
                    </div>
                  </div>
                </div>
              )}

              {watchMode === 'vertical' && (
                <div className="flex items-center justify-between gap-3">
                  <div className="tabular-nums">
                    <div className="text-[11px] opacity-70">
                      {batteryEstimate.sixHourDrainPct}% / 6h battery
                    </div>
                    <div className="mt-0.5 font-[var(--font-display)] text-lg font-bold">
                      {formatElevation(displayVerticalM, unitSystem)} vertical
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenSos}
                    className="min-h-[44px] shrink-0 rounded-xl bg-[#B91C1C] px-3 text-xs font-bold text-white"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>Wrist SOS</span>
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
