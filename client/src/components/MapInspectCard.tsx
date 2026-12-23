import { memo, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  GitMerge,
  Globe,
  Lock,
  MapPin,
  MessageSquare,
  MessageSquareOff,
  Navigation,
  Pause,
  Play,
  Plus,
  Radio,
  Send,
  Snowflake,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { GroupMember, MeetupPin, PisteDifficulty } from '@alpinesync/core';
import {
  ATTRACTION_CATEGORY_META,
  CONDITION_TAG_OPTIONS,
  type AttractionComment,
  type MountainAttraction,
} from '../lib/communityService';
import { hapticSelection } from '../lib/nativeBridge';
import { getPisteDotClass, getPisteLabel } from '../lib/pisteStyles';
import type { PowderRunCandidate } from '../lib/powderEngine';
import { resolveSwipeDirection } from '../lib/sheetDetents';
import { listLiftReports, postLiftReport, type LiftReportRow } from '../lib/socialService';
import { formatDistance, formatElevation, formatSpeed, type UnitSystem } from '../lib/units';
import type { OsmInspectFeature } from '../map/AlpineMapStage';
import { FeatureElevationSparkline } from './FeatureElevationSparkline';

interface MapInspectCardProps {
  mountainName: string;
  unitSystem: UnitSystem;
  isSignedIn: boolean;
  selectedOsmFeature: OsmInspectFeature | null;
  selectedMember: GroupMember | null;
  selectedMeetupPin?: MeetupPin | null;
  selectedAttraction?: MountainAttraction | null;
  attractionComments?: AttractionComment[];
  commentsLoading?: boolean;
  currentUserId?: string | null;
  powderInfo?: PowderRunCandidate | null;
  isFlyingOver?: boolean;
  onToggleFlyover?: (feat: OsmInspectFeature) => void;
  onClose: () => void;
  onRouteHere: (lngLat: [number, number], label: string, elevationM?: number) => void;
  onSetOrigin: (lngLat: [number, number], label: string, elevationM?: number) => void;
  onAddViaStop?: (lngLat: [number, number], label: string, elevationM?: number) => void;
  onMeetHere: (lngLat: [number, number], label: string, elevationM?: number) => void;
  onInterceptFriend: (friendId: string) => void;
  onOpenAuth: () => void;
  onPostAttractionComment?: (
    attractionId: string,
    body: string,
    tag?: string | null,
  ) => Promise<void>;
  onEditAttraction?: (attr: MountainAttraction) => void;
  onDeleteAttraction?: (attractionId: string) => Promise<void>;
  onToggleAttractionChat?: (attractionId: string, nextEnabled: boolean) => Promise<void>;
  onAddAttractionAtCoords?: (coords: {
    lat: number;
    lng: number;
    elevationM: number;
    suggestedTitle?: string;
  }) => void;
}

const CARD_SHELL_CLASS =
  'hud-glass alpine-contain-panel pointer-events-auto fixed inset-x-2 bottom-[var(--dock-clearance)] z-20 mx-auto max-h-[calc(100dvh-var(--hud-top-clearance)-var(--dock-clearance)-0.5rem)] max-w-md overflow-y-auto rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/95 p-3 shadow-md transition-[max-height] duration-200 lg:inset-x-auto lg:bottom-[var(--dock-clearance)] lg:left-4 lg:mx-0 lg:w-[372px]';

function mapOsmDifficulty(diff?: string): PisteDifficulty | undefined {
  if (!diff) return undefined;
  const d = diff.toLowerCase();
  if (d === 'novice' || d === 'green') return 'green';
  if (d === 'easy' || d === 'blue') return 'blue';
  if (d === 'intermediate' || d === 'red') return 'red';
  if (d === 'advanced' || d === 'black') return 'black';
  if (d === 'expert' || d === 'extreme' || d === 'double_black') return 'double_black';
  if (d === 'freeride' || d === 'yellow') return 'yellow';
  return undefined;
}

function formatSpotLabel(properties?: Record<string, unknown>): string {
  const raw =
    (typeof properties?.subclass === 'string' && properties.subclass) ||
    (typeof properties?.class === 'string' && properties.class) ||
    '';
  const normalized = raw.trim().toLowerCase();
  switch (normalized) {
    case 'alpine_hut':
    case 'wilderness_hut':
      return 'Alpine Hut';
    case 'restaurant':
    case 'biergarten':
      return 'Mountain Restaurant';
    case 'cafe':
      return 'Cafe';
    case 'viewpoint':
      return 'Panoramic Viewpoint';
    case 'toilets':
      return 'Public Restrooms';
    case 'shelter':
      return 'Mountain Shelter';
    case 'hospital':
    case 'doctors':
    case 'clinic':
      return 'Medical / Patrol';
    case 'information':
      return 'Trail Info';
    case 'station':
    case 'rail_station':
    case 'railway':
      return 'Rail Station';
    case 'halt':
      return 'Cog Rail Stop';
    case 'tram_stop':
      return 'Alpine Tram Stop';
    default:
      return normalized
        ? normalized.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())
        : 'Alpine Spot';
  }
}

function normalizeWebsiteUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

function polylineLengthM(coords: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i += 1) {
    const [lng1, lat1] = coords[i - 1];
    const [lng2, lat2] = coords[i];
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    total += 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  return Math.round(total);
}

export const MapInspectCard = memo(function MapInspectCard({
  mountainName,
  unitSystem,
  isSignedIn,
  selectedOsmFeature,
  selectedMember,
  selectedMeetupPin = null,
  selectedAttraction = null,
  attractionComments = [],
  commentsLoading = false,
  currentUserId = null,
  powderInfo = null,
  isFlyingOver = false,
  onToggleFlyover,
  onClose,
  onRouteHere,
  onSetOrigin,
  onAddViaStop,
  onMeetHere,
  onInterceptFriend,
  onOpenAuth,
  onPostAttractionComment,
  onEditAttraction,
  onDeleteAttraction,
  onToggleAttractionChat,
  onAddAttractionAtCoords,
}: MapInspectCardProps) {
  const [reports, setReports] = useState<LiftReportRow[]>([]);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportStatus, setReportStatus] = useState<'open' | 'wind_hold' | 'closed' | 'grooming'>('open');
  const [reportWaitMin, setReportWaitMin] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedGps, setCopiedGps] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [postingComment, setPostingComment] = useState(false);
  const [attractionBusy, setAttractionBusy] = useState(false);
  const [attractionError, setAttractionError] = useState<string | null>(null);
  const swipeStartYRef = useRef<number | null>(null);

  useEffect(() => {
    setCollapsed(false);
    setCopiedGps(false);
    setCommentBody('');
    setSelectedTag(null);
    setAttractionError(null);
  }, [
    selectedOsmFeature?.id,
    selectedMember?.id,
    selectedMeetupPin?.id,
    selectedAttraction?.id,
  ]);

  const toggleCollapsed = () => {
    hapticSelection();
    setCollapsed((prev) => !prev);
  };

  const renderSwipeHandle = () => (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize inspection card"
      onPointerDown={(e) => {
        swipeStartYRef.current = e.clientY;
      }}
      onPointerMove={(e) => {
        if (swipeStartYRef.current === null) return;
        const dir = resolveSwipeDirection(e.clientY - swipeStartYRef.current);
        if (dir) {
          swipeStartYRef.current = null;
          hapticSelection();
          setCollapsed(dir === 'contract');
        }
      }}
      onPointerUp={() => {
        swipeStartYRef.current = null;
      }}
      onPointerCancel={() => {
        swipeStartYRef.current = null;
      }}
      className="flex cursor-ns-resize touch-none items-center justify-center pb-1.5"
    >
      <span className="h-1 w-8 rounded-full bg-[var(--color-border-whisper)]" />
    </div>
  );

  const renderToggleBtn = () => (
    <button
      type="button"
      data-testid="inspect-card-toggle"
      aria-expanded={!collapsed}
      aria-label={collapsed ? 'Expand inspection card' : 'Contract inspection card'}
      onClick={toggleCollapsed}
      className="hud-press flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
    >
      {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
    </button>
  );

  useEffect(() => {
    setReportOpen(false);
    setFeedback(null);
    if (!selectedOsmFeature) {
      setReports([]);
      return;
    }
    let cancelled = false;
    void listLiftReports(mountainName)
      .then((rows) => {
        if (cancelled) return;
        const matched = rows.filter(
          (r) =>
            r.feature_id === selectedOsmFeature.id ||
            r.feature_name.toLowerCase() === selectedOsmFeature.name.toLowerCase(),
        );
        setReports(matched);
      })
      .catch(() => {
        if (!cancelled) setReports([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedOsmFeature?.id, mountainName]);

  if (!selectedOsmFeature && !selectedMember && !selectedMeetupPin && !selectedAttraction) return null;

  if (selectedOsmFeature) {
    const mappedDiff = mapOsmDifficulty(selectedOsmFeature.difficulty);
    const lengthM = polylineLengthM(selectedOsmFeature.coordinates);
    const elevDeltaM =
      selectedOsmFeature.maxElevationM !== undefined &&
      selectedOsmFeature.minElevationM !== undefined
        ? Math.round(selectedOsmFeature.maxElevationM - selectedOsmFeature.minElevationM)
        : null;
    const avgPitchDeg =
      selectedOsmFeature.kind === 'run' && elevDeltaM !== null && lengthM > 10
        ? Math.min(55, Math.round((Math.atan2(Math.abs(elevDeltaM), lengthM) * 180) / Math.PI))
        : null;
    const refCode =
      typeof selectedOsmFeature.properties?.ref === 'string'
        ? selectedOsmFeature.properties.ref
        : undefined;
    const isSpot = selectedOsmFeature.kind === 'spot';
    const isDroppedPin = isSpot && selectedOsmFeature.id.startsWith('dropped-pin-');
    const spotLabel = isDroppedPin
      ? 'Dropped Pin'
      : isSpot
        ? formatSpotLabel(selectedOsmFeature.properties)
        : null;
    const [pinLng, pinLat] = selectedOsmFeature.center;
    const coordsText = `${pinLat.toFixed(5)}, ${pinLng.toFixed(5)}`;
    const spotOpeningHours =
      isSpot && typeof selectedOsmFeature.properties?.opening_hours === 'string'
        ? selectedOsmFeature.properties.opening_hours.trim()
        : null;
    const spotWebsiteUrl = isSpot
      ? normalizeWebsiteUrl(
          selectedOsmFeature.properties?.website ?? selectedOsmFeature.properties?.url,
        )
      : null;
    const spotElevM =
      selectedOsmFeature.maxElevationM ?? selectedOsmFeature.minElevationM ?? undefined;
    const latestReport = reports[0] ?? null;

    const handleReportSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!isSignedIn) {
        onOpenAuth();
        return;
      }
      setSubmitting(true);
      setFeedback(null);
      try {
        const created = await postLiftReport({
          mountainArea: mountainName,
          featureId: selectedOsmFeature.id,
          featureName: selectedOsmFeature.name,
          status: reportStatus,
          waitMinutes: reportWaitMin,
        });
        setReports((prev) => [created, ...prev]);
        setReportOpen(false);
        setFeedback('Report posted live.');
      } catch (err) {
        setFeedback(err instanceof Error ? err.message : 'Unable to post report.');
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <section aria-label="Selected OpenSkiMap feature" className={CARD_SHELL_CLASS}>
        {renderSwipeHandle()}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold capitalize text-[var(--color-ink-primary)]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    selectedOsmFeature.kind === 'run'
                      ? getPisteDotClass(mappedDiff)
                      : selectedOsmFeature.liftType === 'cog_rail'
                        ? 'bg-[#9F1239]'
                        : 'bg-[var(--color-piste-blue)]'
                  }`}
                />
                {selectedOsmFeature.kind === 'lift'
                  ? selectedOsmFeature.liftType === 'cog_rail'
                    ? 'Cog Rail'
                    : selectedOsmFeature.liftType?.replace(/_/g, ' ') ?? 'Lift'
                  : isSpot
                    ? spotLabel
                    : mappedDiff
                      ? getPisteLabel(mappedDiff)
                      : selectedOsmFeature.difficulty ?? 'Run'}
              </span>

              {selectedOsmFeature.grooming && (
                <span className="rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold capitalize text-[var(--color-ink-muted)]">
                  {selectedOsmFeature.grooming}
                </span>
              )}

              {latestReport && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                  <Radio className="h-3 w-3 text-[var(--color-ops-open)]" />
                  <span className="capitalize">{latestReport.status.replace('_', ' ')}</span>
                  {latestReport.wait_minutes !== null && (
                    <span className="tabular-nums">· {latestReport.wait_minutes}m</span>
                  )}
                </span>
              )}

              {selectedOsmFeature.kind === 'run' && powderInfo && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-action-primary-bg)]/12 px-2 py-0.5 text-[11px] font-semibold text-[var(--color-action-primary-bg)]">
                  <Snowflake className="h-3 w-3" />
                  <span className="tabular-nums">
                    Powder {powderInfo.score}/100 · {powderInfo.aspectCardinal}
                  </span>
                </span>
              )}
            </div>

            <h3 className="mt-1 truncate font-[var(--font-display)] text-lg font-bold text-[var(--color-ink-primary)]">
              {refCode ? `#${refCode} ` : ''}
              {selectedOsmFeature.name}
            </h3>

            <p className="tabular-nums mt-0.5 text-xs text-[var(--color-ink-muted)]">
              {isDroppedPin ? (
                <>
                  {coordsText}
                  {spotElevM !== undefined ? ` · Elev ${formatElevation(spotElevM, unitSystem)}` : ''}
                </>
              ) : isSpot ? (
                <>
                  {spotLabel}
                  {selectedOsmFeature.minElevationM !== undefined &&
                  selectedOsmFeature.maxElevationM !== undefined &&
                  Math.round(selectedOsmFeature.minElevationM) !==
                    Math.round(selectedOsmFeature.maxElevationM)
                    ? ` · ${formatElevation(selectedOsmFeature.minElevationM, unitSystem)} to ${formatElevation(selectedOsmFeature.maxElevationM, unitSystem)}`
                    : spotElevM !== undefined
                      ? ` · Elev ${formatElevation(spotElevM, unitSystem)}`
                      : ''}
                </>
              ) : (
                <>
                  {lengthM > 0 ? `${formatDistance(lengthM, unitSystem)}` : 'Point feature'}
                  {elevDeltaM !== null ? ` · ${formatElevation(elevDeltaM, unitSystem)} vertical` : ''}
                  {avgPitchDeg !== null ? ` · ${avgPitchDeg}° avg` : ''}
                  {selectedOsmFeature.maxPitchDeg !== undefined && selectedOsmFeature.maxPitchDeg > 0
                    ? ` · ${selectedOsmFeature.maxPitchDeg}° max`
                    : ''}
                  {selectedOsmFeature.maxElevationM !== undefined
                    ? ` · Top ${formatElevation(selectedOsmFeature.maxElevationM, unitSystem)}`
                    : ''}
                </>
              )}
            </p>

            {isSpot && (spotOpeningHours || spotWebsiteUrl) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-ink-muted)]">
                {spotOpeningHours && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span className="truncate max-w-[200px]">{spotOpeningHours}</span>
                  </span>
                )}
                {spotWebsiteUrl && (
                  <a
                    href={spotWebsiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 font-semibold text-[var(--color-ink-primary)] hover:underline"
                  >
                    <span>Website</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                )}
              </div>
            )}

            {selectedOsmFeature.kind === 'run' && powderInfo && powderInfo.reasons.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {powderInfo.reasons.slice(0, 3).map((reason) => (
                  <span
                    key={reason}
                    className="rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] text-[var(--color-ink-muted)]"
                  >
                    {reason}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {renderToggleBtn()}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspection card"
              className="hud-press touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!collapsed && (
          <>
            {selectedOsmFeature.elevationProfile &&
              selectedOsmFeature.elevationProfile.length >= 3 && (
                <FeatureElevationSparkline
                  profile={selectedOsmFeature.elevationProfile}
                  unitSystem={unitSystem}
                />
              )}

            <div
              className={`mt-2.5 grid grid-cols-2 gap-1.5 ${
                onAddViaStop ? 'sm:grid-cols-3' : 'sm:grid-cols-4'
              }`}
            >
          <button
            type="button"
            onClick={() =>
              onRouteHere(
                selectedOsmFeature.center,
                selectedOsmFeature.name,
                selectedOsmFeature.maxElevationM,
              )
            }
            className="hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[var(--color-action-primary-bg)] px-2 text-xs font-semibold text-[var(--color-action-primary-fg)]"
          >
            <Navigation className="h-3.5 w-3.5" />
            <span>Route Here</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onSetOrigin(
                selectedOsmFeature.center,
                selectedOsmFeature.name,
                selectedOsmFeature.minElevationM,
              )
            }
            className="hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            <Compass className="h-3.5 w-3.5" />
            <span>Set Origin</span>
          </button>

          {onAddViaStop && (
            <button
              type="button"
              onClick={() =>
                onAddViaStop(
                  selectedOsmFeature.center,
                  selectedOsmFeature.name,
                  selectedOsmFeature.maxElevationM ?? selectedOsmFeature.minElevationM,
                )
              }
              className="hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Stop</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onMeetHere(
                selectedOsmFeature.center,
                selectedOsmFeature.name,
                selectedOsmFeature.maxElevationM,
              )
            }
            className="hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Meet Here</span>
          </button>

          {isDroppedPin && (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(coordsText);
                setCopiedGps(true);
                window.setTimeout(() => setCopiedGps(false), 1800);
              }}
              className="hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              {copiedGps ? (
                <Check className="h-3.5 w-3.5 text-[var(--color-ops-open)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedGps ? 'Copied' : 'Copy GPS'}</span>
            </button>
          )}

          {!isDroppedPin && (
            <button
              type="button"
              onClick={() => {
                if (!isSignedIn) onOpenAuth();
                else setReportOpen((v) => !v);
              }}
              className="hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              <Radio className="h-3.5 w-3.5" />
              <span>Report</span>
            </button>
          )}

          {onToggleFlyover && selectedOsmFeature.coordinates.length >= 2 && (
            <button
              type="button"
              data-testid="inspect-flyover-btn"
              onClick={() => onToggleFlyover(selectedOsmFeature)}
              aria-pressed={isFlyingOver}
              className={`hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold ${
                isFlyingOver
                  ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                  : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
              }`}
            >
              {isFlyingOver ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isFlyingOver ? 'Stop Tour' : 'Flyover'}</span>
            </button>
          )}

          {isSpot && onAddAttractionAtCoords && (
            <button
              type="button"
              onClick={() =>
                onAddAttractionAtCoords({
                  lat: pinLat,
                  lng: pinLng,
                  elevationM: spotElevM ?? 0,
                  suggestedTitle: isDroppedPin ? undefined : selectedOsmFeature.name,
                })
              }
              className="hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Attraction</span>
            </button>
          )}
        </div>

        {feedback && <p className="mt-2 text-xs text-[var(--color-ink-muted)]">{feedback}</p>}

        {reportOpen && (
          <form onSubmit={handleReportSubmit} className="mt-2.5 flex items-center gap-1.5 border-t border-[var(--color-border-whisper)] pt-2.5">
            <select
              value={reportStatus}
              onChange={(e) =>
                setReportStatus(e.target.value as 'open' | 'wind_hold' | 'closed' | 'grooming')
              }
              aria-label="Status"
              className="min-h-[44px] flex-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-2 text-base text-[var(--color-ink-primary)] sm:text-xs"
            >
              <option value="open">Open</option>
              <option value="wind_hold">Wind Hold</option>
              <option value="closed">Closed</option>
              <option value="grooming">Grooming</option>
            </select>
            <input
              type="number"
              min={0}
              max={90}
              value={reportWaitMin}
              onChange={(e) => setReportWaitMin(Number(e.target.value) || 0)}
              aria-label="Wait minutes"
              className="tabular-nums min-h-[44px] w-16 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-2 text-base text-[var(--color-ink-primary)] sm:text-xs"
            />
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
            >
              Post
            </button>
          </form>
        )}
          </>
        )}
      </section>
    );
  }

  if (selectedAttraction) {
    const catMeta = ATTRACTION_CATEGORY_META[selectedAttraction.category] ?? {
      label: selectedAttraction.category,
      color: '#475569',
    };
    const isCreator =
      Boolean(currentUserId) && currentUserId === selectedAttraction.creator_id;
    const visibilityLabel =
      selectedAttraction.visibility === 'public'
        ? 'Public'
        : selectedAttraction.visibility === 'group'
          ? 'Squad'
          : 'Private';

    const handleCommentSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!isSignedIn) {
        onOpenAuth();
        return;
      }
      const trimmed = commentBody.trim();
      if (!trimmed || !onPostAttractionComment) return;
      setPostingComment(true);
      setAttractionError(null);
      try {
        await onPostAttractionComment(selectedAttraction.id, trimmed, selectedTag);
        setCommentBody('');
        setSelectedTag(null);
      } catch (err) {
        setAttractionError(err instanceof Error ? err.message : 'Unable to post comment.');
      } finally {
        setPostingComment(false);
      }
    };

    return (
      <section aria-label="Selected mountain attraction" className={CARD_SHELL_CLASS}>
        {renderSwipeHandle()}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: catMeta.color }}
                />
                {catMeta.label}
              </span>

              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-muted)]">
                {selectedAttraction.visibility === 'public' ? (
                  <Globe className="h-3 w-3" />
                ) : selectedAttraction.visibility === 'group' ? (
                  <Users className="h-3 w-3" />
                ) : (
                  <Lock className="h-3 w-3" />
                )}
                {visibilityLabel}
              </span>

              {selectedAttraction.difficulty && (
                <span className="rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold capitalize text-[var(--color-ink-muted)]">
                  {selectedAttraction.difficulty.replace(/_/g, ' ')}
                </span>
              )}
            </div>

            <h3 className="mt-1 truncate font-[var(--font-display)] text-lg font-bold text-[var(--color-ink-primary)]">
              {selectedAttraction.title}
            </h3>

            <p className="tabular-nums mt-0.5 text-xs text-[var(--color-ink-muted)]">
              {selectedAttraction.elevation_m !== null && selectedAttraction.elevation_m !== undefined
                ? `${formatElevation(selectedAttraction.elevation_m, unitSystem)} · `
                : ''}
              {selectedAttraction.aspect ? `${selectedAttraction.aspect} · ` : ''}
              @{selectedAttraction.creator_handle || selectedAttraction.creator_name || 'rider'}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {renderToggleBtn()}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close attraction card"
              className="hud-press touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!collapsed && (
          <div className="mt-2.5 space-y-2.5">
            {/* Spec chips */}
            {(selectedAttraction.kicker_size ||
              selectedAttraction.landing_steepness ||
              selectedAttraction.snow_condition ||
              selectedAttraction.best_time) && (
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {selectedAttraction.kicker_size && (
                  <span className="rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 font-medium text-[var(--color-ink-primary)]">
                    Size: {selectedAttraction.kicker_size}
                  </span>
                )}
                {selectedAttraction.landing_steepness && (
                  <span className="rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 font-medium text-[var(--color-ink-primary)]">
                    Landing: {selectedAttraction.landing_steepness}
                  </span>
                )}
                {selectedAttraction.snow_condition && (
                  <span className="rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 font-medium text-[var(--color-ink-primary)]">
                    Snow: {selectedAttraction.snow_condition}
                  </span>
                )}
                {selectedAttraction.best_time && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 font-medium text-[var(--color-ink-muted)]">
                    <Clock className="h-3 w-3" />
                    {selectedAttraction.best_time}
                  </span>
                )}
              </div>
            )}

            {selectedAttraction.description && (
              <p className="text-xs text-[var(--color-ink-primary)]">
                {selectedAttraction.description}
              </p>
            )}

            {selectedAttraction.access_hint && (
              <p className="text-xs text-[var(--color-ink-muted)]">
                <span className="font-semibold text-[var(--color-ink-primary)]">Access: </span>
                {selectedAttraction.access_hint}
              </p>
            )}

            {selectedAttraction.hazards && (
              <div className="flex items-start gap-1.5 rounded-xl border border-[#B4690E]/30 bg-[#B4690E]/10 px-2.5 py-2 text-xs text-[var(--color-ink-primary)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B4690E]" />
                <span>{selectedAttraction.hazards}</span>
              </div>
            )}

            {/* Primary Actions */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onRouteHere(
                    [selectedAttraction.lng, selectedAttraction.lat],
                    selectedAttraction.title,
                    selectedAttraction.elevation_m ?? undefined,
                  )
                }
                className="hud-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-2 text-xs font-semibold text-[var(--color-action-primary-fg)]"
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>Route Here</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onMeetHere(
                    [selectedAttraction.lng, selectedAttraction.lat],
                    selectedAttraction.title,
                    selectedAttraction.elevation_m ?? undefined,
                  )
                }
                className="hud-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>Meet Here</span>
              </button>
            </div>

            {/* Creator Controls */}
            {isCreator && (
              <div className="grid grid-cols-3 gap-1.5 border-t border-[var(--color-border-whisper)] pt-2">
                {onEditAttraction && (
                  <button
                    type="button"
                    onClick={() => onEditAttraction(selectedAttraction)}
                    className="hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                )}
                {onToggleAttractionChat && (
                  <button
                    type="button"
                    disabled={attractionBusy}
                    onClick={() => {
                      setAttractionBusy(true);
                      setAttractionError(null);
                      void onToggleAttractionChat(
                        selectedAttraction.id,
                        !selectedAttraction.chat_enabled,
                      )
                        .catch((err) =>
                          setAttractionError(
                            err instanceof Error ? err.message : 'Unable to update chat setting.',
                          ),
                        )
                        .finally(() => setAttractionBusy(false));
                    }}
                    className="hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)] disabled:opacity-50"
                  >
                    {selectedAttraction.chat_enabled ? (
                      <MessageSquare className="h-3.5 w-3.5 text-[var(--color-ops-open)]" />
                    ) : (
                      <MessageSquareOff className="h-3.5 w-3.5 text-[var(--color-ink-muted)]" />
                    )}
                    <span>{selectedAttraction.chat_enabled ? 'Chat ON' : 'Chat OFF'}</span>
                  </button>
                )}
                {onDeleteAttraction && (
                  <button
                    type="button"
                    disabled={attractionBusy}
                    onClick={() => {
                      setAttractionBusy(true);
                      setAttractionError(null);
                      void onDeleteAttraction(selectedAttraction.id)
                        .catch((err) =>
                          setAttractionError(
                            err instanceof Error ? err.message : 'Unable to delete spot.',
                          ),
                        )
                        .finally(() => setAttractionBusy(false));
                    }}
                    className="hud-press flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#B91C1C]/10 px-2 text-xs font-semibold text-[#B91C1C] disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            )}

            {attractionError && (
              <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                {attractionError}
              </p>
            )}

            {/* Spot Chat & Comments */}
            <div className="border-t border-[var(--color-border-whisper)] pt-2.5">
              {selectedAttraction.chat_enabled ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
                      Spot Chat & Comments
                    </span>
                    <span className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                      {attractionComments.length}
                    </span>
                  </div>

                  {/* Comment feed */}
                  {commentsLoading ? (
                    <p className="text-xs text-[var(--color-ink-muted)]">Loading spot chat...</p>
                  ) : attractionComments.length === 0 ? (
                    <p className="text-xs text-[var(--color-ink-muted)]">
                      No condition updates yet. Drop the first report.
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
                      {attractionComments.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl bg-[var(--color-bg-surface)] px-2.5 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-semibold text-[var(--color-ink-primary)]">
                              @{c.sender_handle || c.sender_name || 'rider'}
                            </span>
                            {c.condition_tag && (
                              <span className="rounded-md bg-[var(--color-bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-action-primary-bg)]">
                                {c.condition_tag}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[var(--color-ink-primary)]">{c.body}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 1-tap condition tag pills */}
                  <div className="flex flex-wrap gap-1">
                    {CONDITION_TAG_OPTIONS.map((tag) => {
                      const active = selectedTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSelectedTag((prev) => (prev === tag ? null : tag))}
                          className={`min-h-[44px] rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                              : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink-primary)]'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>

                  {/* Composer */}
                  <form onSubmit={handleCommentSubmit} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      data-testid="attraction-comment-input"
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value)}
                      placeholder={
                        isSignedIn ? 'Share snow or landing update...' : 'Sign in to post...'
                      }
                      className="min-h-[44px] flex-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-xs"
                    />
                    <button
                      type="submit"
                      disabled={postingComment || (isSignedIn && !commentBody.trim())}
                      aria-label="Post spot comment"
                      className="hud-press flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)] disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                </div>
              ) : (
                <div
                  data-testid="attraction-chat-disabled"
                  className="flex items-center gap-2 rounded-xl bg-[var(--color-bg-surface)] px-3 py-2.5 text-xs text-[var(--color-ink-muted)]"
                >
                  <MessageSquareOff className="h-4 w-4 shrink-0" />
                  <span>Comments & chat disabled for this spot</span>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }

  if (selectedMeetupPin) {
    return (
      <section aria-label="Selected meetup pin" className={CARD_SHELL_CLASS}>
        {renderSwipeHandle()}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
              Squad Meetup Pin
            </div>
            <h3 className="truncate font-[var(--font-display)] text-lg font-bold text-[var(--color-ink-primary)]">
              {selectedMeetupPin.label}
            </h3>
            {!collapsed && (
              <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                Dropped by {selectedMeetupPin.createdBy}
                {selectedMeetupPin.note ? ` · ${selectedMeetupPin.note}` : ''}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {renderToggleBtn()}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close meetup card"
              className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {!collapsed && (
          <button
            type="button"
            onClick={() =>
              onRouteHere(
                [selectedMeetupPin.lng, selectedMeetupPin.lat],
                selectedMeetupPin.label,
                selectedMeetupPin.elevationM,
              )
            }
            className="mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
          >
            <Navigation className="h-3.5 w-3.5" />
            <span>Route to Meetup Pin</span>
          </button>
        )}
      </section>
    );
  }

  if (selectedMember) {
    return (
      <section aria-label="Selected squad rider" className={CARD_SHELL_CLASS}>
        {renderSwipeHandle()}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
              Live Squad Rider
            </div>
            <h3 className="truncate font-[var(--font-display)] text-lg font-bold text-[var(--color-ink-primary)]">
              {selectedMember.name}
            </h3>
            {!collapsed && (
              <p className="tabular-nums mt-0.5 text-xs text-[var(--color-ink-muted)]">
                {formatElevation(selectedMember.elevationM, unitSystem)} ·{' '}
                {formatSpeed(selectedMember.heading.speedKmh, unitSystem)} · {selectedMember.heading.summary}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {renderToggleBtn()}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close rider card"
              className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!collapsed && (
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() =>
                onRouteHere(
                  [selectedMember.lng, selectedMember.lat],
                  selectedMember.name,
                  selectedMember.elevationM,
                )
              }
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              <Navigation className="h-3.5 w-3.5" />
              <span>Route Here</span>
            </button>
            <button
              type="button"
              onClick={() => onInterceptFriend(selectedMember.id)}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
            >
              <GitMerge className="h-3.5 w-3.5" />
              <span>Intercept</span>
            </button>
          </div>
        )}
      </section>
    );
  }

  return null;
});
