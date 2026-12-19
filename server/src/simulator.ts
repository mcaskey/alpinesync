import {
  createDemoMembersForResort,
  findNearestNode,
  getResortGraph,
  predictHeadingIntent,
  type GroupMember,
  type HeadingIntent,
  type MountainEdge,
  type OpsStatus,
  type ResortGraph,
} from '@alpinesync/core';
import type { AlpineStore } from './db.js';

export const DEFAULT_GROUP_CODE = 'ALPINE-2026';
export const DEFAULT_RESORT_ID = 'zermatt-cervinia';

interface SimTrack {
  memberId: string;
  name: string;
  initials: string;
  color: string;
  label: string;
  targetName: string;
  state: HeadingIntent['state'];
  speedKmh: number;
  bearingDeg: number;
  points: Array<[number, number, number]>; // [lng, lat, elevationM]
  batteryPct: number;
}

const DEFAULT_SIM_TRACKS: SimTrack[] = [
  {
    memberId: 'maya',
    name: 'Maya Chen',
    initials: 'MC',
    color: '#1D5FA8',
    label: 'Gant-Blauherd Gondola',
    targetName: 'Blauherd',
    state: 'riding_lift',
    speedKmh: 18,
    bearingDeg: 62,
    batteryPct: 86,
    points: [
      [7.7722, 46.0074, 2223],
      [7.7758, 46.0086, 2310],
      [7.7795, 46.0098, 2398],
      [7.7832, 46.0111, 2485],
      [7.7868, 46.0124, 2571],
    ],
  },
  {
    memberId: 'liam',
    name: 'Liam Novak',
    initials: 'LN',
    color: '#1F7A4C',
    label: 'Blue #6 toward Findlerhof',
    targetName: 'Findlerhof',
    state: 'descending',
    speedKmh: 38,
    bearingDeg: 238,
    batteryPct: 79,
    points: [
      [7.7865, 46.0118, 2550],
      [7.7824, 46.0095, 2420],
      [7.7782, 46.0071, 2295],
      [7.7741, 46.0049, 2170],
      [7.7702, 46.0028, 2050],
    ],
  },
  {
    memberId: 'elena',
    name: 'Elena Rossi',
    initials: 'ER',
    color: '#C8352B',
    label: 'Cervinia Sector · Cross-Border Return',
    targetName: 'Plateau Rosa Return',
    state: 'descending',
    speedKmh: 31,
    bearingDeg: 18,
    batteryPct: 72,
    points: [
      [7.7052, 45.9355, 2820],
      [7.7078, 45.9378, 2910],
      [7.7104, 45.9401, 2995],
      [7.7131, 45.9422, 3070],
      [7.7158, 45.9441, 3140],
    ],
  },
];

export interface SimulatorCallbacks {
  onMemberUpdate?: (groupCode: string, member: GroupMember) => void;
  onOpsUpdate?: (resortId: string, edgeId: string, status: OpsStatus) => void;
}

export class MountainSimulator {
  private readonly db: AlpineStore;
  private readonly callbacks: SimulatorCallbacks;
  private timer: NodeJS.Timeout | null = null;
  private enabled = false;
  private step = 0;

  constructor(db: AlpineStore, callbacks: SimulatorCallbacks = {}) {
    this.db = db;
    this.callbacks = callbacks;
  }

  seedDefaultGroup(): GroupMember[] {
    this.db.ensureGroup(
      DEFAULT_GROUP_CODE,
      DEFAULT_RESORT_ID,
      'Zermatt-Cervinia Crew',
    );
    const existing = this.db.getGroupMembers(DEFAULT_GROUP_CODE);
    if (existing.length > 0) {
      return existing;
    }

    const graph = this.safeGetGraph(DEFAULT_RESORT_ID);
    const seeded = this.buildMembersAtStep(0, graph);
    for (const member of seeded) {
      this.db.upsertGroupMember(DEFAULT_GROUP_CODE, member);
    }
    return seeded;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean, intervalMs = 2500): boolean {
    if (enabled) {
      this.start(intervalMs);
    } else {
      this.stop();
    }
    return this.enabled;
  }

  start(intervalMs = 2500): void {
    this.seedDefaultGroup();
    if (this.timer) {
      clearInterval(this.timer);
    }
    this.enabled = true;
    this.timer = setInterval(() => {
      if (this.enabled) {
        this.tick();
      }
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    this.enabled = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  tick(): GroupMember[] {
    this.step += 1;
    const graph = this.safeGetGraph(DEFAULT_RESORT_ID);
    const updated = this.buildMembersAtStep(this.step, graph);
    const activeResult: GroupMember[] = [];
    for (const member of updated) {
      const existing = this.db.getGroupMember(DEFAULT_GROUP_CODE, member.id);
      if (existing && !existing.sharingActive) {
        activeResult.push(existing);
        continue;
      }
      this.db.upsertGroupMember(DEFAULT_GROUP_CODE, member);
      this.callbacks.onMemberUpdate?.(DEFAULT_GROUP_CODE, member);
      activeResult.push(member);
    }
    return activeResult;
  }

  syncToWallClock(nowMs = Date.now()): GroupMember[] {
    this.db.ensureGroup(
      DEFAULT_GROUP_CODE,
      DEFAULT_RESORT_ID,
      'Zermatt-Cervinia Crew',
    );
    const graph = this.safeGetGraph(DEFAULT_RESORT_ID);
    const updated = this.buildMembersAtWallClock(nowMs, graph);
    const activeResult: GroupMember[] = [];
    for (const member of updated) {
      const existing = this.db.getGroupMember(DEFAULT_GROUP_CODE, member.id);
      if (existing && !existing.sharingActive) {
        activeResult.push(existing);
        continue;
      }
      this.db.upsertGroupMember(DEFAULT_GROUP_CODE, member);
      activeResult.push(member);
    }
    return activeResult;
  }

  triggerOpsIncident(
    resortId: string,
    edgeId: string,
    status: OpsStatus = 'wind_hold',
  ): { resortId: string; edgeId: string; status: OpsStatus } {
    this.db.setOpsOverride(resortId, edgeId, status);
    this.callbacks.onOpsUpdate?.(resortId, edgeId, status);
    return { resortId, edgeId, status };
  }

  triggerDefaultWindHold(): {
    resortId: string;
    edgeId: string;
    status: OpsStatus;
  } {
    const graph = this.safeGetGraph(DEFAULT_RESORT_ID);
    const crossBorderLift =
      graph?.edges.find((e) => e.kind === 'lift' && e.isCrossBorderReturn) ??
      graph?.edges.find((e) => e.kind === 'lift') ??
      ({ id: 'gant-blauherd-gondola' } as MountainEdge);

    return this.triggerOpsIncident(
      DEFAULT_RESORT_ID,
      crossBorderLift.id,
      'wind_hold',
    );
  }

  private safeGetGraph(resortId: string): ResortGraph | null {
    try {
      return getResortGraph(resortId);
    } catch {
      return null;
    }
  }

  private buildMembersAtWallClock(
    nowMs: number,
    graph: ResortGraph | null,
  ): GroupMember[] {
    const coreDemoById = this.getCoreDemoMap(graph);
    const stepMs = 2500;

    return DEFAULT_SIM_TRACKS.map((track) => {
      const cycleLen = track.points.length * 2 - 2;
      const stepFloat = ((nowMs / stepMs) % cycleLen + cycleLen) % cycleLen;
      const rawIdx0 = Math.floor(stepFloat);
      const rawIdx1 = (rawIdx0 + 1) % cycleLen;
      const frac = stepFloat - rawIdx0;

      const ptIdx0 =
        rawIdx0 < track.points.length ? rawIdx0 : cycleLen - rawIdx0;
      const ptIdx1 =
        rawIdx1 < track.points.length ? rawIdx1 : cycleLen - rawIdx1;

      const p0 = track.points[ptIdx0];
      const p1 = track.points[ptIdx1];
      const lng = p0[0] + (p1[0] - p0[0]) * frac;
      const lat = p0[1] + (p1[1] - p0[1]) * frac;
      const elevationM = Math.round(p0[2] + (p1[2] - p0[2]) * frac);

      const nearest = graph
        ? this.safeNearestNode(graph, lng, lat)
        : `${track.memberId}-node`;

      const heading = graph
        ? this.safePredictHeading(graph, lng, lat, track)
        : {
            state: track.state,
            edgeName: track.label,
            targetName: track.targetName,
            etaMin: Math.max(1, 5 - ptIdx0),
            bearingDeg: track.bearingDeg,
            speedKmh: track.speedKmh,
            summary: `${track.label} toward ${track.targetName}`,
          };

      const coreBase = coreDemoById.get(track.memberId);
      const minuteDrain = Math.floor((nowMs / 60_000) % 12);

      return {
        id: track.memberId,
        name: coreBase?.name ?? track.name,
        initials: coreBase?.initials ?? track.initials,
        color: coreBase?.color ?? track.color,
        resortId: DEFAULT_RESORT_ID,
        lng,
        lat,
        elevationM,
        nearestNodeId: nearest,
        runOrLiftLabel: track.label,
        batteryPct: Math.max(15, track.batteryPct - minuteDrain),
        sharingActive: true,
        updatedAtMs: nowMs,
        heading,
      };
    });
  }

  private getCoreDemoMap(graph: ResortGraph | null): Map<string, GroupMember> {
    let coreDemoById = new Map<string, GroupMember>();
    if (graph) {
      try {
        for (const m of createDemoMembersForResort(DEFAULT_RESORT_ID)) {
          coreDemoById.set(m.id, m);
        }
      } catch {
        coreDemoById = new Map();
      }
    }
    return coreDemoById;
  }

  private buildMembersAtStep(
    step: number,
    graph: ResortGraph | null,
  ): GroupMember[] {
    const now = Date.now();
    const coreDemoById = this.getCoreDemoMap(graph);

    return DEFAULT_SIM_TRACKS.map((track) => {
      const cycleLen = track.points.length * 2 - 2;
      const rawIdx = step % cycleLen;
      const ptIdx =
        rawIdx < track.points.length ? rawIdx : cycleLen - rawIdx;
      const [lng, lat, elevationM] = track.points[ptIdx];

      const nearest = graph
        ? this.safeNearestNode(graph, lng, lat)
        : `${track.memberId}-node`;

      const heading = graph
        ? this.safePredictHeading(graph, lng, lat, track)
        : {
            state: track.state,
            edgeName: track.label,
            targetName: track.targetName,
            etaMin: Math.max(1, 5 - ptIdx),
            bearingDeg: track.bearingDeg,
            speedKmh: track.speedKmh,
            summary: `${track.label} toward ${track.targetName}`,
          };

      const coreBase = coreDemoById.get(track.memberId);

      return {
        id: track.memberId,
        name: coreBase?.name ?? track.name,
        initials: coreBase?.initials ?? track.initials,
        color: coreBase?.color ?? track.color,
        resortId: DEFAULT_RESORT_ID,
        lng,
        lat,
        elevationM,
        nearestNodeId: nearest,
        runOrLiftLabel: track.label,
        batteryPct: Math.max(15, track.batteryPct - Math.floor(step / 20)),
        sharingActive: true,
        updatedAtMs: now,
        heading,
      };
    });
  }

  private safeNearestNode(
    graph: ResortGraph,
    lng: number,
    lat: number,
  ): string {
    try {
      return findNearestNode(graph, lng, lat).nodeId;
    } catch {
      return graph.nodes[0]?.id ?? 'base';
    }
  }

  private safePredictHeading(
    graph: ResortGraph,
    lng: number,
    lat: number,
    track: SimTrack,
  ): HeadingIntent {
    try {
      return predictHeadingIntent(
        graph,
        lng,
        lat,
        track.speedKmh,
        track.bearingDeg,
      );
    } catch {
      return {
        state: track.state,
        edgeName: track.label,
        targetName: track.targetName,
        etaMin: 4,
        bearingDeg: track.bearingDeg,
        speedKmh: track.speedKmh,
        summary: `${track.label} -> ${track.targetName}`,
      };
    }
  }
}
