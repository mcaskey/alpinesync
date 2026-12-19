import {
  aggregateLiftWaitTimes,
  createDemoMembersForResort,
  evaluateLastLiftGuardrails,
  findNearestNode,
  getResortGraph,
  getResortLocalMinutesOfDay,
  predictHeadingIntent,
  type GroupMember,
  type HeadingIntent,
  type LastLiftAlert,
  type LiftWaitEstimate,
  type MeetupPin,
  type OpsStatus,
  type ResortGraph,
} from '@alpinesync/core';
import type { AlpineStore } from './db.js';
import { DEFAULT_GROUP_CODE, DEFAULT_RESORT_ID } from './simulator.js';

export interface GroupSnapshotPayload {
  groupCode: string;
  resortId: string;
  members: GroupMember[];
  meetupPins: MeetupPin[];
  waitEstimates: LiftWaitEstimate[];
  opsOverrides: Record<string, OpsStatus>;
  lastLiftAlerts: LastLiftAlert[];
  sessionExpiresAtMs: number;
  updatedAtMs: number;
}

export interface OptInMemberInput {
  groupCode: string;
  memberId?: string;
  memberName?: string;
  resortId?: string;
  sharingActive: boolean;
  lng?: number;
  lat?: number;
  elevationM?: number;
}

export interface TelemetryUpdateInput {
  groupCode: string;
  memberId: string;
  lng: number;
  lat: number;
  elevationM: number;
  speedKmh: number;
  bearingDeg: number;
  batteryPct?: number;
  resortId?: string;
}

export function normalizeGroupCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

export function computeSessionExpiresAtMs(
  timezone = 'Europe/Zurich',
  nowMs = Date.now(),
): number {
  const localMinutes = getResortLocalMinutesOfDay(timezone, nowMs);
  const closeOfDayMinutes = 17 * 60; // 17:00 resort local lift close
  const remainingMinutes =
    localMinutes < closeOfDayMinutes - 15
      ? closeOfDayMinutes - localMinutes
      : 24 * 60 - localMinutes + closeOfDayMinutes;
  return nowMs + remainingMinutes * 60 * 1000;
}

export function safeGetResortGraph(resortId: string): ResortGraph | null {
  try {
    return getResortGraph(resortId);
  } catch {
    return null;
  }
}

export function computeWaitEstimates(
  db: AlpineStore,
  resortId: string,
): LiftWaitEstimate[] {
  const graph = safeGetResortGraph(resortId);
  if (!graph) return [];
  const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
  const samples = db.getWaitSamples(resortId, twoHoursAgo);
  try {
    const map = aggregateLiftWaitTimes(graph, samples, Date.now());
    return Object.values(map);
  } catch {
    return [];
  }
}

export function buildGroupSnapshot(
  db: AlpineStore,
  rawGroupCode: string,
  requestedResortId?: string,
  overrideMinutesOfDay?: number,
): GroupSnapshotPayload {
  const groupCode = normalizeGroupCode(rawGroupCode) || rawGroupCode;
  const existingGroup = db.getGroup(groupCode);
  const resortId =
    requestedResortId ?? existingGroup?.resortId ?? DEFAULT_RESORT_ID;

  if (!existingGroup) {
    db.ensureGroup(groupCode, resortId);
  }

  let members = db.getGroupMembers(groupCode);
  if (members.length === 0 && groupCode !== DEFAULT_GROUP_CODE) {
    try {
      const demo = createDemoMembersForResort(resortId);
      for (const m of demo) {
        db.upsertGroupMember(groupCode, m);
      }
      members = db.getGroupMembers(groupCode);
    } catch {
      members = [];
    }
  }

  const meetupPins = db.getMeetupPins(groupCode);
  const opsOverrides = db.getOpsOverrides(resortId);
  const waitEstimates = computeWaitEstimates(db, resortId);

  const graph = safeGetResortGraph(resortId);
  let lastLiftAlerts: LastLiftAlert[] = [];
  if (graph) {
    const waitMap: Record<string, number> = {};
    for (const est of waitEstimates) {
      waitMap[est.liftId] = est.waitMinutes;
    }
    const validNodeIds = new Set(graph.nodes.map((n) => n.id));
    const selfMember = members.find(
      (m) => m.id === 'user-self' && validNodeIds.has(m.nearestNodeId),
    );
    const firstActiveOnResort = members.find(
      (m) => m.sharingActive && validNodeIds.has(m.nearestNodeId),
    );
    const firstOnResort = members.find((m) =>
      validNodeIds.has(m.nearestNodeId),
    );
    const anchorNodeId =
      selfMember?.nearestNodeId ??
      firstActiveOnResort?.nearestNodeId ??
      firstOnResort?.nearestNodeId ??
      graph.nodes[0]?.id ??
      'base';

    const nowMinutesOfDay =
      typeof overrideMinutesOfDay === 'number' &&
      Number.isFinite(overrideMinutesOfDay) &&
      overrideMinutesOfDay >= 0 &&
      overrideMinutesOfDay <= 24 * 60
        ? overrideMinutesOfDay
        : getResortLocalMinutesOfDay(graph.summary.timezone);

    try {
      lastLiftAlerts = evaluateLastLiftGuardrails(
        graph,
        anchorNodeId,
        nowMinutesOfDay,
        waitMap,
        opsOverrides,
      );
    } catch {
      lastLiftAlerts = [];
    }
  }

  const sessionExpiresAtMs = computeSessionExpiresAtMs(
    graph?.summary.timezone ?? 'Europe/Zurich',
  );

  return {
    groupCode,
    resortId,
    members,
    meetupPins,
    waitEstimates,
    opsOverrides,
    lastLiftAlerts,
    sessionExpiresAtMs,
    updatedAtMs: Date.now(),
  };
}

function buildInitials(displayName: string, fallback = 'AS'): string {
  const letters = displayName
    .trim()
    .split(/\s+/)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 2);
  return letters || fallback;
}

export function upsertOptInMember(
  db: AlpineStore,
  input: OptInMemberInput,
): { member: GroupMember; sessionExpiresAtMs: number } {
  const groupCode = normalizeGroupCode(input.groupCode) || input.groupCode;
  const memberId =
    typeof input.memberId === 'string' && input.memberId.trim()
      ? input.memberId.trim()
      : 'user-self';
  const existing = db.getGroupMember(groupCode, memberId);
  const group = db.getGroup(groupCode);
  const resortId =
    typeof input.resortId === 'string' && input.resortId.trim()
      ? input.resortId.trim()
      : existing?.resortId ?? group?.resortId ?? DEFAULT_RESORT_ID;

  db.ensureGroup(groupCode, resortId);

  const graph = safeGetResortGraph(resortId);
  const defaultNode =
    graph?.nodes.find(
      (n) => n.kind === 'village' || n.kind === 'lift_base',
    ) ?? graph?.nodes[0];

  const displayName =
    typeof input.memberName === 'string' && input.memberName.trim()
      ? input.memberName.trim()
      : existing?.name ?? 'Rider';
  const initials = buildInitials(displayName, existing?.initials ?? 'ME');
  const now = Date.now();
  const sessionExpiresAtMs = computeSessionExpiresAtMs(
    graph?.summary.timezone ?? 'Europe/Zurich',
    now,
  );

  if (!input.sharingActive) {
    const fallbackLng =
      existing && existing.resortId === resortId
        ? existing.lng
        : defaultNode?.lng ?? graph?.summary.center[0] ?? 0;
    const fallbackLat =
      existing && existing.resortId === resortId
        ? existing.lat
        : defaultNode?.lat ?? graph?.summary.center[1] ?? 0;
    const fallbackElevationM =
      existing && existing.resortId === resortId
        ? existing.elevationM
        : defaultNode?.elevationM ?? graph?.summary.baseElevationM ?? 2000;
    const nearestNodeId =
      existing && existing.resortId === resortId
        ? existing.nearestNodeId
        : defaultNode?.id ?? 'base';

    const privateMember: GroupMember = {
      id: memberId,
      name: displayName,
      initials,
      color: existing?.color ?? '#1D5FA8',
      resortId,
      lng: fallbackLng,
      lat: fallbackLat,
      elevationM: fallbackElevationM,
      nearestNodeId,
      runOrLiftLabel: 'Sharing Off',
      batteryPct: existing?.batteryPct ?? 96,
      sharingActive: false,
      updatedAtMs: now,
      heading: {
        state: 'stationary',
        edgeName: 'Sharing Off',
        targetNodeId: nearestNodeId,
        targetName: defaultNode?.name ?? 'Private',
        etaMin: 0,
        bearingDeg: 0,
        speedKmh: 0,
        summary: 'Location sharing off',
      },
    };

    db.upsertGroupMember(groupCode, privateMember);
    return { member: privateMember, sessionExpiresAtMs };
  }

  const hasExplicitCoords =
    typeof input.lng === 'number' &&
    Number.isFinite(input.lng) &&
    typeof input.lat === 'number' &&
    Number.isFinite(input.lat);

  const lng = hasExplicitCoords
    ? (input.lng as number)
    : existing && existing.resortId === resortId
      ? existing.lng
      : defaultNode?.lng ?? graph?.summary.center[0] ?? 0;
  const lat = hasExplicitCoords
    ? (input.lat as number)
    : existing && existing.resortId === resortId
      ? existing.lat
      : defaultNode?.lat ?? graph?.summary.center[1] ?? 0;

  let nearestNodeId = defaultNode?.id ?? 'base';
  let nearestElevationM = defaultNode?.elevationM ?? graph?.summary.baseElevationM ?? 2000;
  if (graph) {
    try {
      const nearest = findNearestNode(graph, lng, lat);
      nearestNodeId = nearest.nodeId;
      const foundNode = graph.nodes.find((n) => n.id === nearestNodeId);
      if (foundNode) {
        nearestElevationM = foundNode.elevationM;
      }
    } catch {
      // Keep default node fallback
    }
  }

  const elevationM =
    typeof input.elevationM === 'number' && Number.isFinite(input.elevationM)
      ? input.elevationM
      : existing && existing.resortId === resortId && !hasExplicitCoords
        ? existing.elevationM
        : nearestElevationM;

  let heading: HeadingIntent = {
    state: 'stationary',
    edgeName: defaultNode?.name ?? 'Live GPS',
    targetNodeId: nearestNodeId,
    targetName: defaultNode?.name ?? nearestNodeId,
    etaMin: 0,
    bearingDeg: 0,
    speedKmh: 0,
    summary: `Live at ${defaultNode?.name ?? resortId}`,
  };

  if (graph) {
    try {
      heading = predictHeadingIntent(graph, lng, lat, 0, 0);
    } catch {
      // Keep fallback heading
    }
  }

  const activeMember: GroupMember = {
    id: memberId,
    name: displayName,
    initials,
    color: existing?.color ?? '#1D5FA8',
    resortId,
    lng,
    lat,
    elevationM,
    nearestNodeId,
    runOrLiftLabel: heading.edgeName || defaultNode?.name || 'On Mountain',
    batteryPct: existing?.batteryPct ?? 96,
    sharingActive: true,
    updatedAtMs: now,
    heading,
  };

  db.upsertGroupMember(groupCode, activeMember);
  return { member: activeMember, sessionExpiresAtMs };
}

export function applyMemberTelemetry(
  db: AlpineStore,
  input: TelemetryUpdateInput,
): GroupMember {
  const groupCode = normalizeGroupCode(input.groupCode) || input.groupCode;
  const group = db.getGroup(groupCode);
  const resortId = input.resortId ?? group?.resortId ?? DEFAULT_RESORT_ID;
  db.ensureGroup(groupCode, resortId);

  const existing = db.getGroupMember(groupCode, input.memberId);
  if (existing && !existing.sharingActive) {
    return existing;
  }
  const graph = safeGetResortGraph(resortId);

  let nearestNodeId = existing?.nearestNodeId ?? 'base';
  if (graph) {
    try {
      nearestNodeId = findNearestNode(graph, input.lng, input.lat).nodeId;
    } catch {
      nearestNodeId = existing?.nearestNodeId ?? graph.nodes[0]?.id ?? 'base';
    }
  }

  let heading: HeadingIntent = existing?.heading ?? {
    state: input.speedKmh > 12 ? 'descending' : 'stationary',
    edgeName: 'Live GPS',
    targetName: nearestNodeId,
    etaMin: 3,
    bearingDeg: input.bearingDeg,
    speedKmh: input.speedKmh,
    summary: `${Math.round(input.speedKmh)} km/h`,
  };

  if (graph) {
    try {
      heading = predictHeadingIntent(
        graph,
        input.lng,
        input.lat,
        input.speedKmh,
        input.bearingDeg,
      );
    } catch {
      // Keep fallback heading
    }
  }

  const now = Date.now();
  db.insertTelemetryPacket({
    groupCode,
    memberId: input.memberId,
    lng: input.lng,
    lat: input.lat,
    elevationM: input.elevationM,
    speedKmh: input.speedKmh,
    bearingDeg: input.bearingDeg,
    recordedAtMs: now,
  });

  const displayName = existing?.name ?? input.memberId;
  const initials =
    existing?.initials ??
    displayName
      .split(/\s+/)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 2);

  const member: GroupMember = {
    id: input.memberId,
    name: displayName,
    initials: initials || 'AS',
    color: existing?.color ?? '#1D5FA8',
    resortId,
    lng: input.lng,
    lat: input.lat,
    elevationM: input.elevationM,
    nearestNodeId,
    runOrLiftLabel: heading.edgeName || existing?.runOrLiftLabel || 'On Mountain',
    batteryPct: input.batteryPct ?? existing?.batteryPct ?? 92,
    sharingActive: existing?.sharingActive ?? true,
    updatedAtMs: now,
    heading,
  };

  db.upsertGroupMember(groupCode, member);
  return member;
}
