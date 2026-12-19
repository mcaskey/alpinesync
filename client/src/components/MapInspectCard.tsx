import {
  Compass,
  Eye,
  GitMerge,
  MapPin,
  Navigation,
  Phone,
  ShieldAlert,
  Utensils,
  X,
} from 'lucide-react';
import type {
  GroupMember,
  LiftWaitEstimate,
  MountainEdge,
  MountainPoi,
  OpsStatus,
  ResortGraph,
} from '@alpinesync/core';
import {
  formatDurationMin,
  getOpsDotClass,
  getOpsLabel,
  getPisteDotClass,
  getPisteLabel,
  getPoiKindLabel,
  getWaitDotClass,
} from '../lib/pisteStyles';
import { formatDistance, formatElevation, formatSpeed, type UnitSystem } from '../lib/units';

interface MapInspectCardProps {
  graph: ResortGraph;
  unitSystem: UnitSystem;
  originNodeId: string;
  selectedEdge: MountainEdge | null;
  selectedPoi: MountainPoi | null;
  selectedMember: GroupMember | null;
  waitEstimates: Record<string, LiftWaitEstimate>;
  opsOverrides: Record<string, OpsStatus>;
  onClose: () => void;
  onRouteToNode: (nodeId: string) => void;
  onSetOriginNode: (nodeId: string) => void;
  onMeetHere: (nodeId: string, label: string, note: string) => void;
  onInterceptFriend: (friendId: string) => void;
}

export function MapInspectCard({
  graph,
  unitSystem,
  originNodeId,
  selectedEdge,
  selectedPoi,
  selectedMember,
  waitEstimates,
  opsOverrides,
  onClose,
  onRouteToNode,
  onSetOriginNode,
  onMeetHere,
  onInterceptFriend,
}: MapInspectCardProps) {
  if (!selectedEdge && !selectedPoi && !selectedMember) return null;

  if (selectedEdge) {
    const fromNode = graph.nodes.find((n) => n.id === selectedEdge.fromNodeId);
    const toNode = graph.nodes.find((n) => n.id === selectedEdge.toNodeId);
    const elevDelta =
      fromNode && toNode ? toNode.elevationM - fromNode.elevationM : 0;
    const effectiveStatus = opsOverrides[selectedEdge.id] ?? selectedEdge.status;
    const waitEst = waitEstimates[selectedEdge.id];
    const waitBadge = waitEst?.badge ?? '<5m';
    const routeTargetNodeId =
      selectedEdge.toNodeId === originNodeId ? selectedEdge.fromNodeId : selectedEdge.toNodeId;

    return (
      <section
        aria-label="Selected lift or piste details"
        className="pointer-events-auto fixed inset-x-0 bottom-24 z-20 mx-auto w-[min(94vw,520px)] rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3.5 shadow-md backdrop-blur-md"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-xs font-semibold capitalize text-[var(--color-ink-primary)]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    selectedEdge.kind === 'piste'
                      ? getPisteDotClass(selectedEdge.difficulty)
                      : 'bg-[var(--color-piste-blue)]'
                  }`}
                />
                {selectedEdge.kind === 'lift'
                  ? selectedEdge.liftType?.replace('_', ' ') ?? 'Lift'
                  : getPisteLabel(selectedEdge.difficulty)}
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                <span className={`h-1.5 w-1.5 rounded-full ${getOpsDotClass(effectiveStatus)}`} />
                {getOpsLabel(effectiveStatus)}
              </span>

              {selectedEdge.kind === 'lift' && (
                <span className="tabular-nums inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                  <span className={`h-1.5 w-1.5 rounded-full ${getWaitDotClass(waitBadge)}`} />
                  Queue {waitBadge}
                </span>
              )}
            </div>

            <h3 className="mt-1.5 font-[var(--font-display)] text-xl font-bold leading-tight text-[var(--color-ink-primary)]">
              {selectedEdge.number
                ? `${selectedEdge.name} #${selectedEdge.number}`
                : selectedEdge.name}
            </h3>

            <div className="tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--color-ink-muted)]">
              <span>{selectedEdge.sector}</span>
              <span>·</span>
              <span>{formatDistance(selectedEdge.lengthM, unitSystem)}</span>
              {elevDelta !== 0 && (
                <>
                  <span>·</span>
                  <span>
                    {elevDelta > 0 ? '+' : '-'}
                    {formatElevation(Math.abs(elevDelta), unitSystem)}
                  </span>
                </>
              )}
              <span>·</span>
              <span>{formatDurationMin(selectedEdge.durationSec)}</span>
              {selectedEdge.closesAt && (
                <>
                  <span>·</span>
                  <span>Closes {selectedEdge.closesAt}</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="touch-target flex shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onRouteToNode(routeTargetNodeId)}
            className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-2.5 text-xs font-semibold text-[var(--color-action-primary-fg)]"
          >
            <Navigation className="h-3.5 w-3.5 shrink-0" />
            <span>Route Here</span>
          </button>

          <button
            type="button"
            onClick={() => onSetOriginNode(selectedEdge.fromNodeId)}
            className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span>Set Origin</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onMeetHere(
                selectedEdge.toNodeId,
                `Meet at ${selectedEdge.name}`,
                `${selectedEdge.sector} station`,
              )
            }
            className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>Meet Here</span>
          </button>
        </div>
      </section>
    );
  }

  if (selectedPoi) {
    const PoiIcon =
      selectedPoi.kind === 'restaurant'
        ? Utensils
        : selectedPoi.kind === 'patrol'
          ? ShieldAlert
          : selectedPoi.kind === 'viewpoint'
            ? Eye
            : MapPin;

    return (
      <section
        aria-label="Selected mountain place details"
        className="pointer-events-auto fixed inset-x-0 bottom-24 z-20 mx-auto w-[min(94vw,520px)] rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3.5 shadow-md backdrop-blur-md"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                <PoiIcon className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" />
                {getPoiKindLabel(selectedPoi.kind)}
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    selectedPoi.isOpenNow
                      ? 'bg-[var(--color-ops-open)]'
                      : 'bg-[var(--color-ops-alert)]'
                  }`}
                />
                {selectedPoi.isOpenNow ? 'Open' : 'Closed'}
              </span>

              {selectedPoi.pedestrianAccessible && (
                <span className="inline-flex items-center rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                  Sightseeing / Pedestrian Access
                </span>
              )}
            </div>

            <h3 className="mt-1.5 font-[var(--font-display)] text-xl font-bold leading-tight text-[var(--color-ink-primary)]">
              {selectedPoi.name}
            </h3>

            <div className="tabular-nums mt-0.5 text-xs text-[var(--color-ink-muted)]">
              {selectedPoi.sector} · {formatElevation(selectedPoi.elevationM, unitSystem)} · {selectedPoi.hours}
            </div>

            {selectedPoi.specialtyDish && (
              <p className="mt-1 text-xs font-medium text-[var(--color-ink-primary)]">
                Specialty: {selectedPoi.specialtyDish}
              </p>
            )}
            <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">{selectedPoi.summary}</p>

            {selectedPoi.dietaryTags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedPoi.dietaryTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-medium capitalize text-[var(--color-ink-primary)]"
                  >
                    {tag.replace('_', ' ')}
                  </span>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="touch-target flex shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className={`mt-3 grid gap-2 ${selectedPoi.phone ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <button
            type="button"
            onClick={() => onRouteToNode(selectedPoi.nodeId)}
            className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-2.5 text-xs font-semibold text-[var(--color-action-primary-fg)]"
          >
            <Navigation className="h-3.5 w-3.5 shrink-0" />
            <span>Route Here</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onMeetHere(
                selectedPoi.nodeId,
                `Meet at ${selectedPoi.name}`,
                selectedPoi.specialtyDish ?? selectedPoi.hours,
              )
            }
            className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>Meet Here</span>
          </button>

          {selectedPoi.phone && (
            <a
              href={`tel:${selectedPoi.phone.replace(/\s+/g, '')}`}
              className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              <Phone className="h-3.5 w-3.5 shrink-0" />
              <span>Call</span>
            </a>
          )}
        </div>
      </section>
    );
  }

  if (selectedMember) {
    return (
      <section
        aria-label="Selected group rider details"
        className="pointer-events-auto fixed inset-x-0 bottom-24 z-20 mx-auto w-[min(94vw,520px)] rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3.5 shadow-md backdrop-blur-md"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-control-selected-bg)] text-xs font-bold text-[var(--color-control-selected-fg)]">
              {selectedMember.initials}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-[var(--font-display)] text-xl font-bold leading-tight text-[var(--color-ink-primary)]">
                {selectedMember.name}
              </h3>
              <div className="truncate text-xs text-[var(--color-ink-muted)]">
                {selectedMember.heading.summary}
              </div>
              <div className="tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--color-ink-muted)]">
                <span>{formatSpeed(selectedMember.heading.speedKmh, unitSystem)}</span>
                <span>·</span>
                <span>{formatElevation(selectedMember.elevationM, unitSystem)}</span>
                <span>·</span>
                <span>Battery {selectedMember.batteryPct}%</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="touch-target flex shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onRouteToNode(selectedMember.nearestNodeId)}
            className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            <Navigation className="h-3.5 w-3.5 shrink-0" />
            <span>Route</span>
          </button>

          <button
            type="button"
            onClick={() => onInterceptFriend(selectedMember.id)}
            className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
          >
            <GitMerge className="h-3.5 w-3.5 shrink-0" />
            <span>Intercept</span>
          </button>
        </div>
      </section>
    );
  }

  return null;
}
