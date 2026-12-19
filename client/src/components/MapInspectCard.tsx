import {
  Compass,
  Eye,
  GitMerge,
  MapPin,
  Mountain,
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
  MountainNode,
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
import { formatCleanEdgeTitle } from '../map/geojsonBuilders';

interface MapInspectCardProps {
  graph: ResortGraph;
  unitSystem: UnitSystem;
  originNodeId: string;
  selectedEdge: MountainEdge | null;
  selectedPoi: MountainPoi | null;
  selectedMember: GroupMember | null;
  selectedNode?: MountainNode | null;
  waitEstimates: Record<string, LiftWaitEstimate>;
  opsOverrides: Record<string, OpsStatus>;
  onClose: () => void;
  onRouteToNode: (nodeId: string) => void;
  onSetOriginNode: (nodeId: string) => void;
  onMeetHere: (nodeId: string, label: string, note: string) => void;
  onInterceptFriend: (friendId: string) => void;
}

const CARD_SHELL_CLASS =
  'pointer-events-auto fixed inset-x-2 bottom-[4.55rem] z-20 mx-auto max-w-md rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/95 p-3 shadow-md backdrop-blur-md lg:inset-x-auto lg:bottom-[4.75rem] lg:left-4 lg:mx-0 lg:w-[372px]';

export function MapInspectCard({
  graph,
  unitSystem,
  originNodeId,
  selectedEdge,
  selectedPoi,
  selectedMember,
  selectedNode = null,
  waitEstimates,
  opsOverrides,
  onClose,
  onRouteToNode,
  onSetOriginNode,
  onMeetHere,
  onInterceptFriend,
}: MapInspectCardProps) {
  if (!selectedEdge && !selectedPoi && !selectedMember && !selectedNode) return null;

  if (selectedEdge) {
    const fromNode = graph.nodes.find((n) => n.id === selectedEdge.fromNodeId);
    const toNode = graph.nodes.find((n) => n.id === selectedEdge.toNodeId);
    const elevDelta = fromNode && toNode ? toNode.elevationM - fromNode.elevationM : 0;
    const effectiveStatus = opsOverrides[selectedEdge.id] ?? selectedEdge.status;
    const waitEst = waitEstimates[selectedEdge.id];
    const waitBadge = waitEst?.badge ?? '<5m';
    const routeTargetNodeId =
      selectedEdge.toNodeId === originNodeId ? selectedEdge.fromNodeId : selectedEdge.toNodeId;
    const displayTitle =
      selectedEdge.kind === 'piste'
        ? formatCleanEdgeTitle(selectedEdge.name, selectedEdge.number)
        : selectedEdge.name;

    return (
      <section aria-label="Selected lift or piste details" className={CARD_SHELL_CLASS}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold capitalize text-[var(--color-ink-primary)]">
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

              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                <span className={`h-1.5 w-1.5 rounded-full ${getOpsDotClass(effectiveStatus)}`} />
                {getOpsLabel(effectiveStatus)}
              </span>

              {selectedEdge.kind === 'lift' && (
                <span className="tabular-nums inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                  <span className={`h-1.5 w-1.5 rounded-full ${getWaitDotClass(waitBadge)}`} />
                  Queue {waitBadge}
                </span>
              )}
            </div>

            <h3 className="mt-1 font-[var(--font-display)] text-lg font-bold leading-tight text-[var(--color-ink-primary)]">
              {displayTitle}
            </h3>

            <div className="tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--color-ink-muted)]">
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
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onRouteToNode(routeTargetNodeId)}
            className="touch-target flex items-center justify-center gap-1 rounded-xl bg-[var(--color-action-primary-bg)] px-2 text-xs font-semibold text-[var(--color-action-primary-fg)]"
          >
            <Navigation className="h-3.5 w-3.5 shrink-0" />
            <span>Route Here</span>
          </button>

          <button
            type="button"
            onClick={() => onSetOriginNode(selectedEdge.fromNodeId)}
            className="touch-target flex items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span>Set Origin</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onMeetHere(
                selectedEdge.toNodeId,
                `Meet at ${displayTitle}`,
                `${selectedEdge.sector} station`,
              )
            }
            className="touch-target flex items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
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
      <section aria-label="Selected mountain place details" className={CARD_SHELL_CLASS}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                <PoiIcon className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" />
                {getPoiKindLabel(selectedPoi.kind)}
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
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
                <span className="inline-flex items-center rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                  Sightseeing Access
                </span>
              )}
            </div>

            <h3 className="mt-1 font-[var(--font-display)] text-lg font-bold leading-tight text-[var(--color-ink-primary)]">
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
              <div className="mt-1.5 flex flex-wrap gap-1">
                {selectedPoi.dietaryTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md bg-[var(--color-bg-surface)] px-1.5 py-0.5 text-[11px] font-medium capitalize text-[var(--color-ink-primary)]"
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
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className={`mt-2.5 grid gap-1.5 ${selectedPoi.phone ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <button
            type="button"
            onClick={() => onRouteToNode(selectedPoi.nodeId)}
            className="touch-target flex items-center justify-center gap-1 rounded-xl bg-[var(--color-action-primary-bg)] px-2 text-xs font-semibold text-[var(--color-action-primary-fg)]"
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
            className="touch-target flex items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>Meet Here</span>
          </button>

          {selectedPoi.phone && (
            <a
              href={`tel:${selectedPoi.phone.replace(/\s+/g, '')}`}
              className="touch-target flex items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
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
      <section aria-label="Selected group rider details" className={CARD_SHELL_CLASS}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-control-selected-bg)] text-xs font-bold text-[var(--color-control-selected-fg)]">
              {selectedMember.initials}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-[var(--font-display)] text-lg font-bold leading-tight text-[var(--color-ink-primary)]">
                {selectedMember.name}
              </h3>
              <div className="truncate text-xs text-[var(--color-ink-muted)]">
                {selectedMember.heading.summary}
              </div>
              <div className="tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--color-ink-muted)]">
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
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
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

  if (selectedNode) {
    const connectedLifts = graph.edges.filter(
      (e) =>
        e.kind === 'lift' && (e.fromNodeId === selectedNode.id || e.toNodeId === selectedNode.id),
    ).length;
    const connectedPistes = graph.edges.filter(
      (e) =>
        e.kind === 'piste' && (e.fromNodeId === selectedNode.id || e.toNodeId === selectedNode.id),
    ).length;

    return (
      <section aria-label="Selected mountain station details" className={CARD_SHELL_CLASS}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold capitalize text-[var(--color-ink-primary)]">
                <Mountain className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" />
                {selectedNode.kind.replace('_', ' ')}
              </span>
              <span className="tabular-nums rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                {formatElevation(selectedNode.elevationM, unitSystem)}
              </span>
            </div>

            <h3 className="mt-1 font-[var(--font-display)] text-lg font-bold leading-tight text-[var(--color-ink-primary)]">
              {selectedNode.name}
            </h3>

            <div className="tabular-nums mt-0.5 text-xs text-[var(--color-ink-muted)]">
              {selectedNode.sector} · {connectedLifts} lifts · {connectedPistes} pistes
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onRouteToNode(selectedNode.id)}
            className="touch-target flex items-center justify-center gap-1 rounded-xl bg-[var(--color-action-primary-bg)] px-2 text-xs font-semibold text-[var(--color-action-primary-fg)]"
          >
            <Navigation className="h-3.5 w-3.5 shrink-0" />
            <span>Route Here</span>
          </button>

          <button
            type="button"
            onClick={() => onSetOriginNode(selectedNode.id)}
            className="touch-target flex items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span>Set Origin</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onMeetHere(
                selectedNode.id,
                `Meet at ${selectedNode.name}`,
                `${selectedNode.sector} (${formatElevation(selectedNode.elevationM, unitSystem)})`,
              )
            }
            className="touch-target flex items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>Meet Here</span>
          </button>
        </div>
      </section>
    );
  }

  return null;
}
