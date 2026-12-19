import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Clock, MapPin, Moon, Sun, Users, Utensils, X } from 'lucide-react';
import { predictHeadingIntent, type GroupMember, type LiftWaitEstimate, type MeetupPin } from '@alpinesync/core';
import { AlpineMapStage } from '../map/AlpineMapStage';
import { createSpectatorMeetup, fetchShareSnapshot, type ShareSnapshot } from '../lib/api';
import { createSpectatorPinByCode, getSpectatorGroupByCode } from '../lib/socialService';
import {
  formatElevation,
  loadUnitSystem,
  saveUnitSystem,
  type UnitSystem,
} from '../lib/units';

interface SpectatorViewProps {
  token: string;
}

export function SpectatorView({ token }: SpectatorViewProps) {
  const [snapshot, setSnapshot] = useState<ShareSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [is3D, setIs3D] = useState(true);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(() => loadUnitSystem());
  const [focusTarget, setFocusTarget] = useState<{ lng: number; lat: number; zoom?: number } | null>(null);

  const [suggestOpen, setSuggestOpen] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState('');
  const [companionName, setCompanionName] = useState('Family Companion');
  const [meetupLabel, setMeetupLabel] = useState('Lunch Meetup');
  const [meetupNote, setMeetupNote] = useState('Meet on the sun terrace');
  const [submittingMeetup, setSubmittingMeetup] = useState(false);
  const [meetupSentBanner, setMeetupSentBanner] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const handleToggleUnits = () => {
    setUnitSystem((prev) => {
      const next = prev === 'metric' ? 'imperial' : 'metric';
      saveUnitSystem(next);
      return next;
    });
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await fetchShareSnapshot(token);
        if (!active) return;

        // Merge any real live Supabase squad members & meetup pins for this group code
        try {
          const sbGroup = await getSpectatorGroupByCode(data.session.groupCode);
          if (sbGroup && active) {
            const sbMembers: GroupMember[] = (sbGroup.members ?? [])
              .filter(
                (m) => m.sharing_location && typeof m.lng === 'number' && typeof m.lat === 'number',
              )
              .map((m) => {
                const name = m.display_name || m.handle || 'Rider';
                const initials = name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((s) => s[0]?.toUpperCase() ?? '')
                  .join('');
                const lng = m.lng as number;
                const lat = m.lat as number;
                const elev = m.elevation_m ?? data.graph.summary.baseElevationM;
                return {
                  id: m.user_id,
                  name,
                  initials: initials || 'R',
                  color: m.avatar_color || '#1D5FA8',
                  resortId: data.graph.summary.id,
                  sharingActive: true,
                  lng,
                  lat,
                  elevationM: elev,
                  nearestNodeId: m.user_id,
                  runOrLiftLabel: m.activity_label ?? 'On mountain',
                  batteryPct: 100,
                  updatedAtMs: Date.parse(m.updated_at) || Date.now(),
                  heading: predictHeadingIntent(
                    data.graph,
                    lng,
                    lat,
                    m.speed_kmh ?? 0,
                    m.bearing_deg ?? 0,
                  ),
                };
              });

            const sbPins: MeetupPin[] = (sbGroup.meetup_pins ?? []).map((p) => ({
              id: p.id,
              groupCode: data.session.groupCode,
              resortId: data.graph.summary.id,
              nodeId: p.id,
              label: p.label,
              note: p.note ?? undefined,
              createdBy: p.created_by_name,
              lng: p.lng,
              lat: p.lat,
              elevationM: p.elevation_m,
              createdAtMs: Date.parse(p.created_at) || Date.now(),
            }));

            const mergedMembers = [
              ...sbMembers,
              ...data.members.filter((m) => !sbMembers.some((sm) => sm.id === m.id)),
            ];
            const mergedPins = [
              ...sbPins,
              ...data.meetupPins.filter((p) => !sbPins.some((sp) => sp.id === p.id)),
            ];
            setSnapshot({
              ...data,
              members: mergedMembers,
              meetupPins: mergedPins,
            });
            setError(null);
            return;
          }
        } catch {
          // Ignore Supabase spectator lookup errors gracefully
        }

        setSnapshot(data);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Share link unavailable or expired.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    const timer = window.setInterval(load, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [token]);

  const waitMap = useMemo<Record<string, LiftWaitEstimate>>(() => {
    const map: Record<string, LiftWaitEstimate> = {};
    if (!snapshot) return map;
    for (const item of snapshot.waitEstimates) {
      map[item.liftId] = item;
    }
    return map;
  }, [snapshot]);

  const lunchOptions = useMemo(() => {
    if (!snapshot) return [];
    const { graph } = snapshot;
    const seenNodeIds = new Set<string>();
    const options: Array<{ nodeId: string; label: string; pedestrian: boolean }> = [];

    const sortedPois = [...graph.pois]
      .filter((p) => p.kind === 'restaurant' || p.kind === 'viewpoint')
      .sort((a, b) => Number(Boolean(b.pedestrianAccessible)) - Number(Boolean(a.pedestrianAccessible)));

    for (const poi of sortedPois) {
      if (seenNodeIds.has(poi.nodeId)) continue;
      seenNodeIds.add(poi.nodeId);
      const accessTag = poi.pedestrianAccessible ? ' · Sightseeing Access' : '';
      options.push({
        nodeId: poi.nodeId,
        label: `${poi.name}${accessTag} (${formatElevation(poi.elevationM, unitSystem)})`,
        pedestrian: Boolean(poi.pedestrianAccessible),
      });
    }

    for (const node of graph.nodes) {
      if (seenNodeIds.has(node.id)) continue;
      seenNodeIds.add(node.id);
      options.push({
        nodeId: node.id,
        label: `${node.name} · ${node.sector} (${formatElevation(node.elevationM, unitSystem)})`,
        pedestrian: false,
      });
    }

    return options;
  }, [snapshot, unitSystem]);

  if (loading) {
    return (
      <main className="flex h-full w-full items-center justify-center bg-[var(--color-bg-canvas)] p-6 text-center">
        <div className="rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-6 shadow-md">
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]">
            Loading Live Spectator View
          </h1>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Connecting to mountain group positions...
          </p>
        </div>
      </main>
    );
  }

  if (error || !snapshot) {
    return (
      <main className="flex h-full w-full items-center justify-center bg-[var(--color-bg-canvas)] p-6 text-center">
        <div className="max-w-sm rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-6 shadow-md">
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]">
            Spectator Link Expired
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
            {error || 'This live mountain share session is no longer active.'}
          </p>
          <a
            href="/"
            className="touch-target mt-4 inline-flex items-center justify-center rounded-xl bg-[var(--color-action-primary-bg)] px-5 text-sm font-semibold text-[var(--color-action-primary-fg)]"
          >
            Open AlpineSync
          </a>
        </div>
      </main>
    );
  }

  const { session, graph, members, meetupPins, opsOverrides } = snapshot;
  const expiresInMin = Math.max(0, Math.round((session.expiresAtMs - Date.now()) / 60000));
  const primaryPin = meetupPins[0] ?? null;
  const meetupPoi = primaryPin
    ? graph.pois.find((p) => p.nodeId === primaryPin.nodeId) ??
      graph.pois.find((p) => p.pedestrianAccessible) ??
      graph.pois[0]
    : graph.pois.find((p) => p.pedestrianAccessible && p.kind === 'restaurant') ??
      graph.pois[0];

  const effectiveSelectedNodeId = selectedNodeId || lunchOptions[0]?.nodeId || graph.nodes[0]?.id || '';

  const handleSuggestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSelectedNodeId || !meetupLabel.trim()) return;
    setSubmittingMeetup(true);
    try {
      const pin = await createSpectatorMeetup(token, {
        nodeId: effectiveSelectedNodeId,
        label: meetupLabel.trim(),
        note: meetupNote.trim() || undefined,
        createdBy: companionName.trim() || 'Family Companion',
      });
      void createSpectatorPinByCode({
        code: session.groupCode,
        createdByName: companionName.trim() || 'Family Companion',
        label: meetupLabel.trim(),
        note: meetupNote.trim() || null,
        lng: pin.lng,
        lat: pin.lat,
        elev: pin.elevationM,
      }).catch(() => undefined);
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              meetupPins: [pin, ...prev.meetupPins.filter((p) => p.id !== pin.id)],
            }
          : prev,
      );
      setFocusTarget({ lng: pin.lng, lat: pin.lat, zoom: 15 });
      setSuggestOpen(false);
      setMeetupSentBanner(`Sent "${pin.label}" to group map`);
    } finally {
      setSubmittingMeetup(false);
    }
  };

  return (
    <div
      data-spectator="true"
      className="relative h-full w-full overflow-hidden bg-[var(--color-bg-canvas)]"
    >
      {/* Full-bleed live 3D companion map */}
      <div className="absolute inset-0">
        <AlpineMapStage
          graph={graph}
          theme={theme}
          basemapMode={theme === 'dark' ? 'night' : 'topo'}
          is3D={is3D}
          showOnlineTerrain={true}
          unitSystem={unitSystem}
          topHudOffsetPx={64}
          mapPadding={{ top: 64, right: 20, bottom: sheetExpanded || suggestOpen ? 280 : 148, left: 20 }}
          members={members}
          meetupPins={meetupPins}
          waitEstimates={waitMap}
          opsOverrides={opsOverrides}
          activeRoute={null}
          activeStepIndex={0}
          interceptResult={null}
          replayTrack={null}
          replayIndex={0}
          userPosition={null}
          focusTarget={focusTarget}
        />
      </div>

      {/* Compact Top Spectator Header */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] md:px-4 md:pt-3">
        <div className="pointer-events-auto mx-auto flex max-w-xl items-center justify-between gap-2 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/92 px-3 py-1.5 shadow-md backdrop-blur-md xl:mx-0 xl:w-[400px]">
          <div className="min-w-0 flex-1">
            <h1 className="font-[var(--font-display)] text-base font-bold leading-tight text-[var(--color-ink-primary)] sm:text-lg">
              {graph.summary.name}
            </h1>
            <div className="tabular-nums flex items-center gap-1.5 text-[11px] text-[var(--color-ink-muted)]">
              <span>{session.groupCode}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 font-medium text-[var(--color-ink-primary)]">
                <Clock className="h-3 w-3 shrink-0" />
                {expiresInMin}m
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleToggleUnits}
              aria-label={`Switch to ${unitSystem === 'metric' ? 'imperial (ft)' : 'metric (m)'} units`}
              className="touch-target rounded-xl bg-[var(--color-bg-surface)] px-2.5 font-[var(--font-mono)] text-xs font-bold text-[var(--color-ink-primary)]"
            >
              {unitSystem === 'metric' ? 'm' : 'ft'}
            </button>
            <button
              type="button"
              onClick={() => setIs3D((v) => !v)}
              aria-label={is3D ? 'Switch to 2D map' : 'Switch to 3D terrain'}
              className="touch-target rounded-xl bg-[var(--color-bg-surface)] px-2.5 font-[var(--font-mono)] text-xs font-bold text-[var(--color-ink-primary)]"
            >
              {is3D ? '3D' : '2D'}
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label={theme === 'light' ? 'Switch to Storm Dark' : 'Switch to Daylight'}
              className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
            >
              {theme === 'light' ? <Moon className="h-4 w-4 sm:h-5 sm:w-5" /> : <Sun className="h-4 w-4 sm:h-5 sm:w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Compact Collapsible Bottom Companion Sheet (Left-Docked on XL Desktop) */}
      <section
        aria-label="Live group and meetup summary"
        className="pointer-events-auto fixed inset-x-2 bottom-2 z-20 mx-auto max-h-[46vh] max-w-xl overflow-y-auto rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/94 p-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] shadow-md backdrop-blur-md xl:inset-x-auto xl:bottom-4 xl:left-4 xl:mx-0 xl:w-[400px]"
      >
        <div className="mb-2 flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setSheetExpanded((v) => !v)}
            aria-expanded={sheetExpanded}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-left transition-colors duration-150 hover:bg-[var(--color-bg-surface)]"
          >
            <Users className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
            <h2 className="font-[var(--font-display)] text-base font-bold text-[var(--color-ink-primary)] sm:text-lg">
              Live Riders ({members.length})
            </h2>
            {sheetExpanded ? (
              <ChevronDown className="h-4 w-4 text-[var(--color-ink-muted)]" />
            ) : (
              <ChevronUp className="h-4 w-4 text-[var(--color-ink-muted)]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setSuggestOpen((v) => !v);
              setMeetupSentBanner(null);
            }}
            aria-expanded={suggestOpen}
            className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold transition-colors duration-150 ${
              suggestOpen
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'bg-[var(--color-action-primary-bg)] text-[var(--color-action-primary-fg)]'
            }`}
          >
            {suggestOpen ? 'Cancel' : 'Suggest Lunch Meetup'}
          </button>
        </div>

        {meetupSentBanner && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-3 py-2 text-xs font-medium text-[var(--color-ink-primary)]">
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 shrink-0 text-[var(--color-ops-open)]" />
              <span>{meetupSentBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setMeetupSentBanner(null)}
              aria-label="Dismiss confirmation"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-ink-muted)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {suggestOpen && (
          <form
            onSubmit={handleSuggestSubmit}
            className="mb-2.5 space-y-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3"
          >
            <div className="text-xs font-semibold text-[var(--color-ink-primary)]">
              Pin a Lunch or Gondola Meetup for the Group
            </div>

            <select
              value={effectiveSelectedNodeId}
              onChange={(e) => setSelectedNodeId(e.target.value)}
              aria-label="Select lunch meetup spot"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
            >
              {lunchOptions.map((opt) => (
                <option key={opt.nodeId} value={opt.nodeId}>
                  {opt.label}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={companionName}
                onChange={(e) => setCompanionName(e.target.value)}
                placeholder="Your name"
                aria-label="Your companion name"
                className="min-h-[48px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
              />
              <input
                type="text"
                value={meetupLabel}
                onChange={(e) => setMeetupLabel(e.target.value)}
                placeholder="Meetup title (e.g. Lunch Meetup)"
                aria-label="Meetup title"
                className="min-h-[48px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
              />
            </div>

            <input
              type="text"
              value={meetupNote}
              onChange={(e) => setMeetupNote(e.target.value)}
              placeholder="Optional note (e.g. Table by the terrace)"
              aria-label="Meetup note"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
            />

            <button
              type="submit"
              disabled={submittingMeetup}
              className="touch-target flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-4 text-xs font-semibold text-[var(--color-action-primary-fg)]"
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>{submittingMeetup ? 'Sending...' : 'Send Meetup Pin'}</span>
            </button>
          </form>
        )}

        {members.length === 0 ? (
          <p className="rounded-xl bg-[var(--color-bg-surface)] px-3 py-2.5 text-xs text-[var(--color-ink-muted)]">
            No riders are currently sharing live GPS telemetry.
          </p>
        ) : !sheetExpanded ? (
          <div className="flex flex-wrap gap-1.5">
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setFocusTarget({ lng: m.lng, lat: m.lat, zoom: 14.8 })}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--color-bg-surface)] px-2.5 py-1 text-left transition-colors duration-150 hover:opacity-90"
              >
                <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] text-[11px] font-bold text-[var(--color-ink-primary)]">
                  {m.initials}
                  <span className="absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-[var(--color-ops-open)]" />
                </span>
                <span className="text-xs font-semibold text-[var(--color-ink-primary)]">
                  {m.name.split(' ')[0]}
                </span>
                <span className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                  {formatElevation(m.elevationM, unitSystem)}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="space-y-1">
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setFocusTarget({ lng: m.lng, lat: m.lat, zoom: 14.8 })}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-2.5 py-1.5 text-left"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] text-xs font-bold text-[var(--color-ink-primary)]">
                      {m.initials}
                      <span className="absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-[var(--color-ops-open)]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-xs font-semibold leading-snug text-[var(--color-ink-primary)] sm:text-sm">
                        {m.name}
                      </div>
                      <div className="break-words text-[11px] leading-snug text-[var(--color-ink-muted)] sm:text-xs">
                        {m.heading.summary}
                      </div>
                    </div>
                  </div>
                  <span className="tabular-nums shrink-0 text-xs font-medium text-[var(--color-ink-muted)]">
                    {formatElevation(m.elevationM, unitSystem)}
                  </span>
                </button>
              ))}
            </div>

            {primaryPin && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" />
                    <span className="break-words text-xs font-semibold leading-snug text-[var(--color-ink-primary)] sm:text-sm">
                      {primaryPin.label}
                    </span>
                  </div>
                  <div className="tabular-nums mt-0.5 break-words text-xs leading-snug text-[var(--color-ink-muted)]">
                    {primaryPin.createdBy}
                    {primaryPin.note ? ` · ${primaryPin.note}` : ''} ·{' '}
                    {formatElevation(primaryPin.elevationM, unitSystem)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFocusTarget({ lng: primaryPin.lng, lat: primaryPin.lat, zoom: 15 })}
                  className="min-h-[44px] shrink-0 rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
                >
                  Center
                </button>
              </div>
            )}

            {meetupPoi && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-2.5 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                    <Utensils className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" />
                    <span className="break-words">{meetupPoi.name}</span>
                    {meetupPoi.pedestrianAccessible && (
                      <span className="rounded-md bg-[var(--color-bg-elevated)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                        Sightseeing Access
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 break-words text-[11px] leading-snug text-[var(--color-ink-muted)] sm:text-xs">
                    {meetupPoi.hours}
                    {meetupPoi.dietaryTags.length > 0
                      ? ` · ${meetupPoi.dietaryTags.map((t) => t.replace('_', ' ')).join(', ')}`
                      : ''}
                  </div>
                </div>
                <span className="tabular-nums shrink-0 text-xs text-[var(--color-ink-muted)]">
                  {formatElevation(meetupPoi.elevationM, unitSystem)}
                </span>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
