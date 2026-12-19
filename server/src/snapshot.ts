import {
  aggregateLiftWaitTimes,
  createDemoMembersForResort,
  evaluateLastLiftGuardrails,
  findNearestNode,
  getResortGraph,
  predictHeadingIntent,
  type GroupMember,
  type HeadingIntent,
  type LastLiftAlert,
  type LiftWaitEstimate,
  type MeetupPin,
  type OpsStatus,
  type ResortGraph,
} from '@alpinesync/core';
import type { AlpineDb } from './db.js';
import { DEFAULT_GROUP_CODE, DEFAULT_RESORT_ID } from './simulator.js';

export interface GroupSnapshotPayload {
  groupCode: string;
  resortId: string;
  members: GroupMember[];
  meetupPins: MeetupPin[];
  waitEstimates: LiftWaitEstimate[];
  opsOverrides: Record<string, OpsStatus>;
  lastLiftAlerts: LastLiftAlert[];
  updatedAtMs: number;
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

export function safeGetResortGraph(resortId: string): ResortGraph | null {
  try {
    return getResortGraph(resortId);
  } catch {
    return null;
  }
}

export function computeWaitEstimates(
  db: AlpineDb,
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
  db: AlpineDb,
  groupCode: string,
  requestedResortId?: string,
): GroupSnapshotPayload {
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
    const anchorNodeId =
      members[0]?.nearestNodeId ?? graph.nodes[0]?.id ?? 'base';
    const now = new Date();
    const nowMinutesOfDay = now.getHours() * 60 + now.getMinutes();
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

  return {
    groupCode,
    resortId,
    members,
    meetupPins,
    waitEstimates,
    opsOverrides,
    lastLiftAlerts,
    updatedAtMs: Date.now(),
  };
}

export function applyMemberTelemetry(
  db: AlpineDb,
  input: TelemetryUpdateInput,
): GroupMember {
  const group = db.getGroup(input.groupCode);
  const resortId = input.resortId ?? group?.resortId ?? DEFAULT_RESORT_ID;
  db.ensureGroup(input.groupCode, resortId);

  const existing = db.getGroupMember(input.groupCode, input.memberId);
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
    groupCode: input.groupCode,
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

  db.upsertGroupMember(input.groupCode, member);
  return member;
}
