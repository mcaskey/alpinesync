import { useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Check,
  Copy,
  ExternalLink,
  GitMerge,
  MapPin,
  Navigation,
  Pause,
  Play,
  Share2,
  Square,
  Trash2,
  Users,
  Watch,
  X,
} from 'lucide-react';
import type {
  BatteryEstimate,
  GroupMember,
  MeetupPin,
  ResortGraph,
  RunLog,
  ShareSession,
  TrackPoint,
} from '@alpinesync/core';

interface GroupDrawerProps {
  open: boolean;
  graph: ResortGraph;
  groupCode: string;
  members: GroupMember[];
  meetupPins: MeetupPin[];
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
  onFocusMember: (member: GroupMember) => void;
  onRouteToNode: (nodeId: string) => void;
  onInterceptFriend: (friendId: string) => void;
  onCreateMeetupPin: (nodeId: string, label: string, note: string) => Promise<void>;
  onCreateShareLink: () => Promise<ShareSession | null>;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onSelectReplayRun: (run: RunLog | null) => void;
  onSetReplayIndex: (index: number) => void;
  onToggleReplayPlay: () => void;
  onDeleteRun: (id: string) => void;
}

export function GroupDrawer({
  open,
  graph,
  groupCode,
  members,
  meetupPins,
  isRecording,
  liveSummary,
  batteryEstimate,
  savedRuns,
  replayRun,
  replayIndex,
  isReplaying,
  onClose,
  onFocusMember,
  onRouteToNode,
  onInterceptFriend,
  onCreateMeetupPin,
  onCreateShareLink,
  onStartRecording,
  onStopRecording,
  onSelectReplayRun,
  onSetReplayIndex,
  onToggleReplayPlay,
  onDeleteRun,
}: GroupDrawerProps) {
  const [subTab, setSubTab] = useState<'friends' | 'meetup' | 'recorder'>('friends');
  const [pinNodeId, setPinNodeId] = useState(() => graph.pois[0]?.nodeId ?? graph.nodes[0]?.id ?? '');
  const [pinLabel, setPinLabel] = useState('Lunch Meetup');
  const [pinNote, setPinNote] = useState('Table outside in the sun');
  const [pinSaving, setPinSaving] = useState(false);

  const [shareSession, setShareSession] = useState<ShareSession | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  if (!open) return null;

  const handleMeetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinNodeId || !pinLabel.trim()) return;
    setPinSaving(true);
    try {
      await onCreateMeetupPin(pinNodeId, pinLabel.trim(), pinNote.trim());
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

  const activeTrack: TrackPoint[] = replayRun?.track ?? [];
  const currentPoint = activeTrack[replayIndex];

  return (
    <aside
      aria-label="Group and run recorder"
      className="pointer-events-auto fixed inset-x-0 bottom-20 z-30 mx-auto max-h-[72vh] w-[min(96vw,560px)] overflow-y-auto rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-4 shadow-2xl"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[var(--color-action-primary-bg)]" />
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
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: member.color || '#1D5FA8' }}
                  >
                    {member.initials}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[var(--color-ink-primary)]">
                        {member.name}
                      </span>
                      <span className="tabular-nums text-xs text-[var(--color-ink-muted)]">
                        {member.elevationM}m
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
      )}

      {/* Meet & Share Tab */}
      {subTab === 'meetup' && (
        <div className="space-y-4">
          <form
            onSubmit={handleMeetupSubmit}
            className="space-y-2.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-ink-primary)]">
              <MapPin className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
              <span>Drop Smart Meetup Pin</span>
            </div>

            <select
              value={pinNodeId}
              onChange={(e) => setPinNodeId(e.target.value)}
              aria-label="Meetup location"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-sm text-[var(--color-ink-primary)]"
            >
              {graph.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} · {n.sector} ({n.elevationM}m)
                </option>
              ))}
            </select>

            <input
              type="text"
              value={pinLabel}
              onChange={(e) => setPinLabel(e.target.value)}
              placeholder="Pin label (e.g. Lunch Meetup)"
              aria-label="Meetup pin label"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-sm text-[var(--color-ink-primary)]"
            />

            <input
              type="text"
              value={pinNote}
              onChange={(e) => setPinNote(e.target.value)}
              placeholder="Optional note"
              aria-label="Meetup pin note"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-sm text-[var(--color-ink-primary)]"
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
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
                Active Meetup Pins
              </div>
              {meetupPins.map((pin) => (
                <div
                  key={pin.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--color-ink-primary)]">
                      {pin.label}
                    </div>
                    <div className="truncate text-xs text-[var(--color-ink-muted)]">
                      {pin.note || 'Meetup spot'} · {pin.elevationM}m
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRouteToNode(pin.nodeId)}
                    className="touch-target shrink-0 rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-action-primary-bg)]"
                  >
                    Route
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Zero-Install Web Share Link */}
          <div className="space-y-2.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-ink-primary)]">
              <Share2 className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
              <span>Zero-Install Spectator Link</span>
            </div>
            <p className="text-xs text-[var(--color-ink-muted)]">
              Share live mountain positions and meetup pins with anyone in a mobile browser.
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
                    {copiedShare ? <Check className="h-4 w-4 text-[#1F7A4C]" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedShare ? 'Copied' : 'Copy Link'}</span>
                  </button>
                  <a
                    href={shareSession.urlPath}
                    target="_blank"
                    rel="noreferrer"
                    className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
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
          {/* Passive Recorder Card */}
          <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
                <span className="text-sm font-semibold text-[var(--color-ink-primary)]">
                  Passive Run Recorder
                </span>
              </div>
              <span className="tabular-nums flex items-center gap-1 text-xs font-medium text-[#1F7A4C]">
                <BatteryCharging className="h-3.5 w-3.5" />
                {batteryEstimate.sixHourDrainPct}% / 6h
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
                <div className="text-[11px] text-[var(--color-ink-muted)]">Vertical</div>
                <div className="tabular-nums text-base font-bold text-[var(--color-ink-primary)]">
                  {liveSummary.verticalM}m
                </div>
              </div>
              <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
                <div className="text-[11px] text-[var(--color-ink-muted)]">Runs</div>
                <div className="tabular-nums text-base font-bold text-[var(--color-ink-primary)]">
                  {liveSummary.runsCount}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
                <div className="text-[11px] text-[var(--color-ink-muted)]">Top Speed</div>
                <div className="tabular-nums text-base font-bold text-[var(--color-ink-primary)]">
                  {Math.round(liveSummary.topSpeedKmh)} km/h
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
                  ? 'bg-[#B91C1C] text-white'
                  : 'bg-[var(--color-action-primary-bg)] text-[var(--color-action-primary-fg)]'
              }`}
            >
              {isRecording ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{isRecording ? 'Stop & Save Run' : 'Start Passive Recording'}</span>
            </button>
          </div>

          {/* 3D Run Replay Scrubber */}
          {replayRun && activeTrack.length > 0 && (
            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[var(--color-ink-primary)]">
                  3D Run Replay
                </span>
                <button
                  type="button"
                  onClick={() => onSelectReplayRun(null)}
                  className="text-xs font-medium text-[var(--color-ink-muted)]"
                >
                  Clear
                </button>
              </div>

              {currentPoint && (
                <div className="tabular-nums mt-1.5 flex items-center justify-between text-xs text-[var(--color-ink-muted)]">
                  <span>Elev {currentPoint.elevationM}m</span>
                  <span>{Math.round(currentPoint.speedKmh)} km/h</span>
                  <span>
                    Point {replayIndex + 1} of {activeTrack.length}
                  </span>
                </div>
              )}

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleReplayPlay}
                  aria-label={isReplaying ? 'Pause 3D replay' : 'Play 3D replay'}
                  className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]"
                >
                  {isReplaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, activeTrack.length - 1)}
                  value={replayIndex}
                  onChange={(e) => onSetReplayIndex(Number(e.target.value))}
                  aria-label="Run replay timeline"
                  className="h-2 flex-1 accent-[var(--color-action-primary-bg)]"
                />
              </div>
            </div>
          )}

          {/* Saved Runs */}
          {savedRuns.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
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
                      {run.verticalM}m vertical · {Math.round(run.topSpeedKmh)} km/h
                    </div>
                    <div className="tabular-nums text-xs text-[var(--color-ink-muted)]">
                      {run.runsCount} runs · {Math.round(run.distanceM / 100) / 10} km
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRun(run.id)}
                    aria-label="Delete saved run"
                    className="touch-target flex items-center justify-center rounded-xl text-[var(--color-ink-muted)] hover:text-[#B91C1C]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Watch Companion Preview */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center gap-2.5">
              <Watch className="h-5 w-5 text-[var(--color-ink-muted)]" />
              <div>
                <div className="text-xs font-semibold text-[var(--color-ink-primary)]">
                  Watch Companion Glance
                </div>
                <div className="text-xs text-[var(--color-ink-muted)]">
                  Glove-ready next turn &amp; group ETA mirror
                </div>
              </div>
            </div>
            <div className="tabular-nums rounded-xl bg-[#101418] px-3 py-2 text-right text-[11px] text-[#F4F6F9]">
              <div className="font-bold">{graph.summary.summitElevationM}m</div>
              <div className="opacity-75">{members[0]?.heading.etaMin ?? 4}m ETA</div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
