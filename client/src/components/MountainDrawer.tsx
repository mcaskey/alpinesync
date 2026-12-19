import { useMemo, useState } from 'react';
import {
  Camera,
  CloudSnow,
  Download,
  HardDrive,
  Mountain,
  Navigation,
  Phone,
  Smartphone,
  Trash2,
  Utensils,
  Wind,
  X,
} from 'lucide-react';
import type {
  DietaryTag,
  LiftWaitEstimate,
  MountainPoi,
  OpsStatus,
  ResortGraph,
  ResortSummary,
} from '@alpinesync/core';
import type { InstalledPackMeta } from '../offline/packStore';
import { getOpsColor, getOpsLabel, getWaitBadgeColor } from '../lib/pisteStyles';

interface MountainDrawerProps {
  open: boolean;
  graph: ResortGraph;
  resorts: ResortSummary[];
  waitEstimates: Record<string, LiftWaitEstimate>;
  opsOverrides: Record<string, OpsStatus>;
  installedPacks: InstalledPackMeta[];
  storageBytes: number;
  offlineMode: boolean;
  onClose: () => void;
  onSimulateWindHold: (edgeId: string, nextStatus: OpsStatus) => Promise<void>;
  onSubmitWaitSample: (liftId: string, dwellSec: number) => Promise<void>;
  onRouteToNode: (nodeId: string) => void;
  onSelectPoi: (poi: MountainPoi) => void;
  onDownloadPack: (resortId: string) => Promise<void>;
  onDeletePack: (resortId: string) => Promise<void>;
  onToggleOfflineMode: () => void;
  onOpenDownloads: () => void;
}

export function MountainDrawer({
  open,
  graph,
  resorts,
  waitEstimates,
  opsOverrides,
  installedPacks,
  storageBytes,
  offlineMode,
  onClose,
  onSimulateWindHold,
  onSubmitWaitSample,
  onRouteToNode,
  onSelectPoi,
  onDownloadPack,
  onDeletePack,
  onToggleOfflineMode,
  onOpenDownloads,
}: MountainDrawerProps) {
  const [subTab, setSubTab] = useState<'ops' | 'weather' | 'dining' | 'offline'>('ops');
  const [selectedLiftId, setSelectedLiftId] = useState(
    () => graph.edges.find((e) => e.kind === 'lift')?.id ?? '',
  );
  const [dwellMinutes, setDwellMinutes] = useState(6);
  const [submittingWait, setSubmittingWait] = useState(false);

  const [dietaryFilters, setDietaryFilters] = useState<DietaryTag[]>([]);
  const [openNowOnly, setOpenNowOnly] = useState(false);
  const [packBusyId, setPackBusyId] = useState<string | null>(null);

  const lifts = useMemo(() => graph.edges.filter((e) => e.kind === 'lift'), [graph.edges]);

  const filteredPois = useMemo(() => {
    return graph.pois.filter((poi) => {
      if (openNowOnly && !poi.isOpenNow) return false;
      for (const tag of dietaryFilters) {
        if (!poi.dietaryTags.includes(tag)) return false;
      }
      return true;
    });
  }, [graph.pois, dietaryFilters, openNowOnly]);

  if (!open) return null;

  const toggleDietary = (tag: DietaryTag) => {
    setDietaryFilters((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleLogWait = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetLift = selectedLiftId || lifts[0]?.id;
    if (!targetLift) return;
    setSubmittingWait(true);
    try {
      await onSubmitWaitSample(targetLift, dwellMinutes * 60);
    } finally {
      setSubmittingWait(false);
    }
  };

  const primaryWindHoldTarget = lifts[1] ?? lifts[0];
  const currentTargetStatus = primaryWindHoldTarget
    ? opsOverrides[primaryWindHoldTarget.id] ?? primaryWindHoldTarget.status
    : 'open';

  const installedIds = new Set(installedPacks.map((p) => p.resortId));

  return (
    <aside
      aria-label="Mountain operations, weather, dining, and offline packs"
      className="pointer-events-auto fixed inset-x-0 bottom-20 z-30 mx-auto max-h-[72vh] w-[min(96vw,580px)] overflow-y-auto rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-4 shadow-2xl"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mountain className="h-5 w-5 text-[var(--color-action-primary-bg)]" />
          <div>
            <h2 className="font-[var(--font-display)] text-2xl font-bold leading-none text-[var(--color-ink-primary)]">
              {graph.summary.name}
            </h2>
            <p className="tabular-nums text-xs text-[var(--color-ink-muted)]">
              {graph.summary.baseElevationM}m to {graph.summary.summitElevationM}m
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close mountain drawer"
          className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <button
        type="button"
        onClick={onOpenDownloads}
        className="mb-3 flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3.5 py-2.5 text-left transition-colors duration-150 hover:bg-[var(--color-bg-canvas)]"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-action-primary-bg)] text-[var(--color-action-primary-fg)]">
            <Smartphone className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-[var(--color-ink-primary)]">
              Get Android &amp; iOS Apps
            </div>
            <div className="truncate text-[11px] text-[var(--color-ink-muted)]">
              Native APK, ARM64 IPA, and Safari profile
            </div>
          </div>
        </div>
        <Download className="h-4 w-4 shrink-0 text-[var(--color-action-primary-bg)]" />
      </button>

      {/* Sub-navigation */}
      <div className="mb-3 grid grid-cols-4 gap-1 rounded-xl bg-[var(--color-bg-surface)] p-1">
        {[
          { id: 'ops' as const, label: 'Ops' },
          { id: 'weather' as const, label: 'Weather' },
          { id: 'dining' as const, label: 'Dining' },
          { id: 'offline' as const, label: 'Offline' },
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

      {/* Ops & Queues Tab */}
      {subTab === 'ops' && (
        <div className="space-y-3">
          {primaryWindHoldTarget && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--color-ink-primary)]">
                  Dynamic Ops Check ({primaryWindHoldTarget.name})
                </div>
                <div className="text-xs text-[var(--color-ink-muted)]">
                  Test live wind-hold broadcast and automatic route recalculation
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSimulateWindHold(
                    primaryWindHoldTarget.id,
                    currentTargetStatus === 'wind_hold' ? 'open' : 'wind_hold',
                  )
                }
                className="touch-target flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
              >
                <Wind className="h-4 w-4" />
                <span>
                  {currentTargetStatus === 'wind_hold' ? 'Reopen Lift' : 'Simulate Wind Hold'}
                </span>
              </button>
            </div>
          )}

          {/* Log Queue Wait */}
          <form
            onSubmit={handleLogWait}
            className="space-y-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3"
          >
            <div className="text-xs font-semibold text-[var(--color-ink-primary)]">
              Log Crowdsourced Lift Queue Wait
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={selectedLiftId || lifts[0]?.id || ''}
                onChange={(e) => setSelectedLiftId(e.target.value)}
                aria-label="Select lift for wait report"
                className="min-h-[48px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-xs text-[var(--color-ink-primary)] sm:col-span-2"
              >
                {lifts.map((lift) => (
                  <option key={lift.id} value={lift.id}>
                    {lift.name}
                  </option>
                ))}
              </select>
              <select
                value={dwellMinutes}
                onChange={(e) => setDwellMinutes(Number(e.target.value))}
                aria-label="Queue wait minutes"
                className="min-h-[48px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 text-xs text-[var(--color-ink-primary)]"
              >
                <option value={2}>2 min</option>
                <option value={6}>6 min</option>
                <option value={11}>11 min</option>
                <option value={22}>22 min</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={submittingWait}
              className="touch-target w-full rounded-xl bg-[var(--color-control-selected-bg)] px-3 text-xs font-semibold text-[var(--color-control-selected-fg)]"
            >
              {submittingWait ? 'Submitting...' : 'Log Queue Wait'}
            </button>
          </form>

          {/* Lift & Piste Status List */}
          <div className="space-y-1.5">
            {lifts.map((lift) => {
              const status = opsOverrides[lift.id] ?? lift.status;
              const wait = waitEstimates[lift.id];
              return (
                <div
                  key={lift.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--color-ink-primary)]">
                      {lift.name}
                    </div>
                    <div className="text-xs text-[var(--color-ink-muted)]">
                      {lift.sector} · {lift.liftType?.replace('_', ' ') ?? 'lift'}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {wait && (
                      <span
                        className="tabular-nums rounded-md px-1.5 py-0.5 text-[11px] font-bold text-white"
                        style={{ backgroundColor: getWaitBadgeColor(wait.badge) }}
                      >
                        {wait.badge}
                      </span>
                    )}
                    <span
                      className="rounded-md px-2 py-0.5 text-[11px] font-semibold text-white"
                      style={{ backgroundColor: getOpsColor(status) }}
                    >
                      {getOpsLabel(status)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Weather & Webcams Tab */}
      {subTab === 'weather' && (
        <div className="space-y-3">
          <div className="space-y-2">
            {graph.weather.map((w) => (
              <div
                key={w.sector}
                className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CloudSnow className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
                    <span className="text-sm font-semibold text-[var(--color-ink-primary)]">
                      {w.sector}
                    </span>
                  </div>
                  <span className="tabular-nums text-xs font-semibold text-[var(--color-ink-primary)]">
                    {w.summitTempC}°C / {w.baseTempC}°C
                  </span>
                </div>
                <div className="tabular-nums mt-2 grid grid-cols-3 gap-2 text-xs text-[var(--color-ink-muted)]">
                  <div>
                    Wind: {w.windKmh} km/h {w.windDirection}
                  </div>
                  <div>Snow: {w.snowDepthCm} cm</div>
                  <div>24h: +{w.newSnow24hCm} cm</div>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
              Live Sector Webcams
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {graph.webcams.map((cam) => (
                <div
                  key={cam.id}
                  className="overflow-hidden rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)]"
                >
                  <div
                    className="relative flex h-24 items-end justify-between p-2.5 text-white"
                    style={{
                      background: `linear-gradient(160deg, ${cam.skyHue || '#1D5FA8'} 0%, #243447 65%, #E9ECF0 100%)`,
                    }}
                  >
                    <span className="inline-flex items-center gap-1 rounded-md bg-black/45 px-2 py-0.5 text-[11px] font-medium">
                      <Camera className="h-3 w-3" />
                      {cam.visibility}
                    </span>
                    <span className="tabular-nums rounded-md bg-black/45 px-2 py-0.5 text-[11px]">
                      {cam.elevationM}m
                    </span>
                  </div>
                  <div className="p-2.5">
                    <div className="text-xs font-semibold text-[var(--color-ink-primary)]">{cam.name}</div>
                    <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                      {cam.tempC}°C · {cam.windKmh} km/h · {cam.updatedAt}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Dining & POIs Tab */}
      {subTab === 'dining' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'vegan', label: 'Vegan' },
                { id: 'vegetarian', label: 'Vegetarian' },
                { id: 'gluten_free', label: 'Gluten-Free' },
                { id: 'walk_in_friendly', label: 'Walk-in Friendly' },
              ] as const
            ).map(({ id, label }) => {
              const active = dietaryFilters.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleDietary(id)}
                  aria-pressed={active}
                  className={`min-h-[48px] rounded-xl px-3 text-xs font-semibold transition-colors duration-150 ${
                    active
                      ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                      : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setOpenNowOnly((v) => !v)}
              aria-pressed={openNowOnly}
              className={`min-h-[48px] rounded-xl px-3 text-xs font-semibold transition-colors duration-150 ${
                openNowOnly
                  ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                  : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
              }`}
            >
              Open Now
            </button>
          </div>

          <div className="space-y-2">
            {filteredPois.map((poi) => (
              <div
                key={poi.id}
                className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Utensils className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
                      <span className="text-sm font-semibold text-[var(--color-ink-primary)]">
                        {poi.name}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                      {poi.sector} · {poi.elevationM}m · {poi.hours}
                    </div>
                  </div>
                  <span
                    className="rounded-md px-2 py-0.5 text-[11px] font-semibold text-white"
                    style={{ backgroundColor: poi.isOpenNow ? '#1F7A4C' : '#B91C1C' }}
                  >
                    {poi.isOpenNow ? 'Open' : 'Closed'}
                  </span>
                </div>

                <p className="mt-1.5 text-xs text-[var(--color-ink-muted)]">{poi.summary}</p>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {poi.dietaryTags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-[var(--color-bg-elevated)] px-2 py-0.5 text-[11px] font-medium capitalize text-[var(--color-ink-primary)]"
                    >
                      {tag.replace('_', ' ')}
                    </span>
                  ))}
                </div>

                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPoi(poi);
                      onRouteToNode(poi.nodeId);
                    }}
                    className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>Route Here</span>
                  </button>

                  {poi.phone && (
                    <a
                      href={`tel:${poi.phone.replace(/\s+/g, '')}`}
                      className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>Call</span>
                    </a>
                  )}
                </div>
              </div>
            ))}

            {filteredPois.length === 0 && (
              <p className="rounded-xl bg-[var(--color-bg-surface)] p-4 text-center text-sm text-[var(--color-ink-muted)]">
                No huts or POIs match the selected filters.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Offline Packs Tab */}
      {subTab === 'offline' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center gap-2.5">
              <HardDrive className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
              <div>
                <div className="text-xs font-semibold text-[var(--color-ink-primary)]">
                  Offline Pack Storage
                </div>
                <div className="tabular-nums text-xs text-[var(--color-ink-muted)]">
                  {installedPacks.length} of {resorts.length} resorts · {Math.round(storageBytes / 1024)} KB
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleOfflineMode}
              className={`touch-target rounded-xl px-3 text-xs font-semibold ${
                offlineMode
                  ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                  : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
              }`}
            >
              {offlineMode ? 'Offline Sim: On' : 'Offline Sim: Off'}
            </button>
          </div>

          <div className="space-y-1.5">
            {resorts.map((resort) => {
              const isInstalled = installedIds.has(resort.id);
              const busy = packBusyId === resort.id;
              return (
                <div
                  key={resort.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--color-ink-primary)]">
                      {resort.name}
                    </div>
                    <div className="tabular-nums text-xs text-[var(--color-ink-muted)]">
                      {resort.region}, {resort.country} · {resort.packSizeKb} KB
                    </div>
                  </div>

                  {isInstalled ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setPackBusyId(resort.id);
                        try {
                          await onDeletePack(resort.id);
                        } finally {
                          setPackBusyId(null);
                        }
                      }}
                      aria-label={`Remove offline pack for ${resort.name}`}
                      className="touch-target flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[#B91C1C]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setPackBusyId(resort.id);
                        try {
                          await onDownloadPack(resort.id);
                        } finally {
                          setPackBusyId(null);
                        }
                      }}
                      aria-label={`Download offline pack for ${resort.name}`}
                      className="touch-target flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{busy ? 'Saving...' : 'Download'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
