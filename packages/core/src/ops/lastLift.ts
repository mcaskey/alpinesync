import { parseHhMmToMinutes } from '../geo.js';
import { findRoute } from '../routing/astar.js';
import type { LastLiftAlert, OpsStatus, ResortGraph, RoutePreferences } from '../types.js';

const RETURN_PREFS: RoutePreferences = {
  avoidBlack: false,
  avoidDoubleBlack: true,
  avoidDragLifts: false,
  pisteOnly: false,
};

const SEVERITY_ORDER: Record<LastLiftAlert['severity'], number> = {
  urgent: 0,
  warning: 1,
  info: 2,
};

export function getResortLocalMinutesOfDay(timezone: string, nowMs = Date.now()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(nowMs));
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12') % 24;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return hour * 60 + minute;
  } catch {
    const d = new Date(nowMs);
    return d.getHours() * 60 + d.getMinutes();
  }
}

export function evaluateLastLiftGuardrails(
  graph: ResortGraph,
  currentNodeId: string,
  nowMinutesOfDay: number,
  waitEstimates?: Record<string, number>,
  opsOverrides?: Record<string, OpsStatus>,
): LastLiftAlert[] {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const currentNode = nodeMap.get(currentNodeId);
  const alerts: LastLiftAlert[] = [];

  for (const edge of graph.edges) {
    if (edge.kind !== 'lift' || !edge.closesAt) continue;

    const status = opsOverrides?.[edge.id] ?? edge.status;
    const closesMin = parseHhMmToMinutes(edge.closesAt);
    const minutesRemaining = Math.round(closesMin - nowMinutesOfDay);

    const isCrossBorderLift = Boolean(edge.isCrossBorderReturn);
    const windowMin = isCrossBorderLift ? 120 : 90;

    // Ignore lifts whose scheduled close has already passed or are still far from closing
    if (minutesRemaining <= 0 || minutesRemaining > windowMin) {
      if (!(isCrossBorderLift && (status === 'wind_hold' || status === 'closed'))) {
        continue;
      }
    }

    const fromNode = nodeMap.get(edge.fromNodeId);
    const toNode = nodeMap.get(edge.toNodeId);
    if (!fromNode || !toNode) continue;

    const waitMin = waitEstimates?.[edge.id] ?? edge.baseWaitMin ?? 0;
    const liftRideMin = edge.durationSec / 60 + waitMin;

    let approachMin = 0;
    if (currentNode && currentNode.id !== edge.fromNodeId) {
      const approach = findRoute(graph, {
        resortId: graph.summary.id,
        fromNodeId: currentNode.id,
        toNodeId: edge.fromNodeId,
        preferences: RETURN_PREFS,
        waitEstimates,
        opsOverrides,
      });
      if (approach.found) {
        approachMin = approach.totalDurationSec / 60;
      } else if (!isCrossBorderLift && currentNode.sector !== edge.sector) {
        // Unrelated lift in another unreachable sector
        continue;
      }
    }

    const estimatedReturnMin = Math.max(1, Math.round(approachMin + liftRideMin));
    const bufferMin = minutesRemaining - estimatedReturnMin;

    let severity: LastLiftAlert['severity'] = 'info';
    if (status === 'wind_hold' || status === 'closed') {
      severity = 'urgent';
    } else if (minutesRemaining <= 0 || bufferMin <= 15) {
      severity = 'urgent';
    } else if (bufferMin <= 45 || minutesRemaining <= 50) {
      severity = 'warning';
    }

    // Only emit info alerts for lifts in the current sector or cross-border return links
    if (
      severity === 'info' &&
      !isCrossBorderLift &&
      currentNode &&
      currentNode.sector !== edge.sector
    ) {
      continue;
    }

    const routeLabel = edge.crossBorderPair ?? `${fromNode.sector} to ${toNode.sector}`;
    const message =
      status === 'wind_hold' || status === 'closed'
        ? `${edge.name} (${routeLabel}) is currently ${status.replace('_', ' ')}. Plan alternate return immediately.`
        : minutesRemaining <= 0
          ? `${edge.name} (${routeLabel}) closed at ${edge.closesAt}.`
          : `${edge.name} (${routeLabel}) closes at ${edge.closesAt} (${minutesRemaining}m left, ~${estimatedReturnMin}m return).`;

    alerts.push({
      id: `last-lift-${edge.id}`,
      liftId: edge.id,
      liftName: edge.name,
      fromSector: fromNode.sector,
      toSector: toNode.sector,
      closesAt: edge.closesAt,
      minutesRemaining,
      estimatedReturnMin,
      severity,
      message,
      returnNodeId: edge.fromNodeId,
    });
  }

  alerts.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return a.minutesRemaining - b.minutesRemaining;
  });

  return alerts;
}
