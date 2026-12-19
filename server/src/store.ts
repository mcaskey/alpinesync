import fs from 'node:fs';
import path from 'node:path';
import type {
  GroupMember,
  LiftWaitSample,
  MeetupPin,
  OpsStatus,
  RunLog,
  ShareSession,
} from '@alpinesync/core';

export interface GroupRecord {
  code: string;
  resortId: string;
  name: string;
  createdAtMs: number;
}

export interface TelemetryPacketInput {
  groupCode: string;
  memberId: string;
  lng: number;
  lat: number;
  elevationM: number;
  speedKmh: number;
  bearingDeg: number;
  recordedAtMs?: number;
}

export interface AlpineStore {
  ensureGroup(code: string, resortId: string, name?: string): GroupRecord;
  setGroupResort(code: string, resortId: string, name?: string): GroupRecord;
  getGroup(code: string): GroupRecord | null;
  upsertGroupMember(groupCode: string, member: GroupMember): void;
  getGroupMembers(groupCode: string): GroupMember[];
  getGroupMember(groupCode: string, memberId: string): GroupMember | null;
  insertTelemetryPacket(packet: TelemetryPacketInput): void;
  insertMeetupPin(pin: MeetupPin): void;
  getMeetupPins(groupCode: string): MeetupPin[];
  deleteMeetupPin(groupCode: string, pinId: string): boolean;
  createShareSession(session: ShareSession): void;
  getShareSession(token: string): ShareSession | null;
  setOpsOverride(resortId: string, edgeId: string, status: OpsStatus): void;
  getOpsOverrides(resortId: string): Record<string, OpsStatus>;
  insertWaitSample(resortId: string, sample: LiftWaitSample): void;
  getWaitSamples(resortId: string, sinceMs?: number): LiftWaitSample[];
  insertRunLog(run: RunLog): void;
  listRunLogs(resortId?: string): RunLog[];
  getRunLog(id: string): RunLog | null;
  deleteRunLog(id: string): boolean;
  close(): void;
}

export interface MemoryStoreOptions {
  snapshotPath?: string | null;
}

interface SerializedMemoryState {
  groups: GroupRecord[];
  members: Array<[string, GroupMember[]]>;
  meetupPins: Array<[string, MeetupPin[]]>;
  shareSessions: ShareSession[];
  opsOverrides: Array<[string, Record<string, OpsStatus>]>;
  waitSamples: Array<[string, LiftWaitSample[]]>;
  runLogs: RunLog[];
}

export const DEFAULT_VERCEL_SNAPSHOT_PATH = '/tmp/alpinesync-state.json';

export class MemoryStore implements AlpineStore {
  private readonly snapshotPath: string | null;
  private groups = new Map<string, GroupRecord>();
  private members = new Map<string, Map<string, GroupMember>>();
  private telemetry: TelemetryPacketInput[] = [];
  private meetupPins = new Map<string, Map<string, MeetupPin>>();
  private shareSessions = new Map<string, ShareSession>();
  private opsOverrides = new Map<string, Record<string, OpsStatus>>();
  private waitSamples = new Map<string, LiftWaitSample[]>();
  private runLogs = new Map<string, RunLog>();

  constructor(options: MemoryStoreOptions = {}) {
    if (options.snapshotPath !== undefined) {
      this.snapshotPath = options.snapshotPath;
    } else if (process.env.VERCEL === '1') {
      this.snapshotPath = DEFAULT_VERCEL_SNAPSHOT_PATH;
    } else {
      this.snapshotPath = null;
    }

    if (this.snapshotPath) {
      this.loadSnapshot(this.snapshotPath);
    }
  }

  ensureGroup(code: string, resortId: string, name?: string): GroupRecord {
    const existing = this.groups.get(code);
    if (existing) {
      return { ...existing };
    }
    const created: GroupRecord = {
      code,
      resortId,
      name: name ?? `Group ${code}`,
      createdAtMs: Date.now(),
    };
    this.groups.set(code, created);
    this.persistSnapshot();
    return { ...created };
  }

  setGroupResort(code: string, resortId: string, name?: string): GroupRecord {
    const existing = this.groups.get(code);
    if (!existing) {
      return this.ensureGroup(code, resortId, name);
    }
    const updated: GroupRecord = {
      ...existing,
      resortId,
      name: name ?? existing.name,
    };
    this.groups.set(code, updated);
    this.persistSnapshot();
    return { ...updated };
  }

  getGroup(code: string): GroupRecord | null {
    const found = this.groups.get(code);
    return found ? { ...found } : null;
  }

  upsertGroupMember(groupCode: string, member: GroupMember): void {
    this.ensureGroup(groupCode, member.resortId);
    let groupMap = this.members.get(groupCode);
    if (!groupMap) {
      groupMap = new Map<string, GroupMember>();
      this.members.set(groupCode, groupMap);
    }
    groupMap.set(member.id, {
      ...member,
      heading: { ...member.heading },
    });
    this.persistSnapshot();
  }

  getGroupMembers(groupCode: string): GroupMember[] {
    const groupMap = this.members.get(groupCode);
    if (!groupMap) return [];
    return Array.from(groupMap.values())
      .map((m) => ({ ...m, heading: { ...m.heading } }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  getGroupMember(groupCode: string, memberId: string): GroupMember | null {
    const found = this.members.get(groupCode)?.get(memberId);
    return found ? { ...found, heading: { ...found.heading } } : null;
  }

  insertTelemetryPacket(packet: TelemetryPacketInput): void {
    this.telemetry.push({
      ...packet,
      recordedAtMs: packet.recordedAtMs ?? Date.now(),
    });
    if (this.telemetry.length > 500) {
      this.telemetry.splice(0, this.telemetry.length - 500);
    }
  }

  insertMeetupPin(pin: MeetupPin): void {
    this.ensureGroup(pin.groupCode, pin.resortId);
    let groupMap = this.meetupPins.get(pin.groupCode);
    if (!groupMap) {
      groupMap = new Map<string, MeetupPin>();
      this.meetupPins.set(pin.groupCode, groupMap);
    }
    groupMap.set(pin.id, { ...pin });
    this.persistSnapshot();
  }

  getMeetupPins(groupCode: string): MeetupPin[] {
    const groupMap = this.meetupPins.get(groupCode);
    if (!groupMap) return [];
    return Array.from(groupMap.values())
      .map((p) => ({ ...p }))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }

  deleteMeetupPin(groupCode: string, pinId: string): boolean {
    const groupMap = this.meetupPins.get(groupCode);
    if (!groupMap) return false;
    const deleted = groupMap.delete(pinId);
    if (deleted) {
      this.persistSnapshot();
    }
    return deleted;
  }

  createShareSession(session: ShareSession): void {
    this.ensureGroup(session.groupCode, session.resortId);
    this.shareSessions.set(session.token, { ...session });
    this.persistSnapshot();
  }

  getShareSession(token: string): ShareSession | null {
    const found = this.shareSessions.get(token);
    return found ? { ...found } : null;
  }

  setOpsOverride(resortId: string, edgeId: string, status: OpsStatus): void {
    const current = this.opsOverrides.get(resortId) ?? {};
    current[edgeId] = status;
    this.opsOverrides.set(resortId, current);
    this.persistSnapshot();
  }

  getOpsOverrides(resortId: string): Record<string, OpsStatus> {
    return { ...(this.opsOverrides.get(resortId) ?? {}) };
  }

  insertWaitSample(resortId: string, sample: LiftWaitSample): void {
    const list = this.waitSamples.get(resortId) ?? [];
    list.push({ ...sample });
    if (list.length > 500) {
      list.splice(0, list.length - 500);
    }
    this.waitSamples.set(resortId, list);
    this.persistSnapshot();
  }

  getWaitSamples(resortId: string, sinceMs = 0): LiftWaitSample[] {
    const list = this.waitSamples.get(resortId) ?? [];
    return list
      .filter((s) => s.recordedAtMs >= sinceMs)
      .map((s) => ({ ...s }))
      .sort((a, b) => b.recordedAtMs - a.recordedAtMs);
  }

  insertRunLog(run: RunLog): void {
    this.runLogs.set(run.id, {
      ...run,
      track: run.track.map((pt) => ({ ...pt })),
    });
    this.persistSnapshot();
  }

  listRunLogs(resortId?: string): RunLog[] {
    return Array.from(this.runLogs.values())
      .filter((r) => !resortId || r.resortId === resortId)
      .map((r) => ({ ...r, track: r.track.map((pt) => ({ ...pt })) }))
      .sort((a, b) => b.startedAtMs - a.startedAtMs);
  }

  getRunLog(id: string): RunLog | null {
    const found = this.runLogs.get(id);
    return found
      ? { ...found, track: found.track.map((pt) => ({ ...pt })) }
      : null;
  }

  deleteRunLog(id: string): boolean {
    const deleted = this.runLogs.delete(id);
    if (deleted) {
      this.persistSnapshot();
    }
    return deleted;
  }

  close(): void {
    this.persistSnapshot();
  }

  private loadSnapshot(filePath: string): void {
    try {
      if (!fs.existsSync(filePath)) return;
      const raw = fs.readFileSync(filePath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Partial<SerializedMemoryState>;

      if (Array.isArray(parsed.groups)) {
        for (const g of parsed.groups) {
          this.groups.set(g.code, g);
        }
      }
      if (Array.isArray(parsed.members)) {
        for (const [groupCode, list] of parsed.members) {
          const map = new Map<string, GroupMember>();
          for (const m of list) map.set(m.id, m);
          this.members.set(groupCode, map);
        }
      }
      if (Array.isArray(parsed.meetupPins)) {
        for (const [groupCode, list] of parsed.meetupPins) {
          const map = new Map<string, MeetupPin>();
          for (const p of list) map.set(p.id, p);
          this.meetupPins.set(groupCode, map);
        }
      }
      if (Array.isArray(parsed.shareSessions)) {
        for (const s of parsed.shareSessions) {
          this.shareSessions.set(s.token, s);
        }
      }
      if (Array.isArray(parsed.opsOverrides)) {
        for (const [resortId, overrides] of parsed.opsOverrides) {
          this.opsOverrides.set(resortId, overrides);
        }
      }
      if (Array.isArray(parsed.waitSamples)) {
        for (const [resortId, samples] of parsed.waitSamples) {
          this.waitSamples.set(resortId, samples);
        }
      }
      if (Array.isArray(parsed.runLogs)) {
        for (const r of parsed.runLogs) {
          this.runLogs.set(r.id, r);
        }
      }
    } catch {
      // Ignore corrupt or unreadable /tmp snapshot on cold start
    }
  }

  private persistSnapshot(): void {
    if (!this.snapshotPath) return;
    try {
      const payload: SerializedMemoryState = {
        groups: Array.from(this.groups.values()),
        members: Array.from(this.members.entries()).map(([k, v]) => [
          k,
          Array.from(v.values()),
        ]),
        meetupPins: Array.from(this.meetupPins.entries()).map(([k, v]) => [
          k,
          Array.from(v.values()),
        ]),
        shareSessions: Array.from(this.shareSessions.values()),
        opsOverrides: Array.from(this.opsOverrides.entries()),
        waitSamples: Array.from(this.waitSamples.entries()),
        runLogs: Array.from(this.runLogs.values()),
      };
      fs.mkdirSync(path.dirname(this.snapshotPath), { recursive: true });
      fs.writeFileSync(this.snapshotPath, JSON.stringify(payload), 'utf8');
    } catch {
      // Best-effort snapshot persistence in serverless /tmp
    }
  }
}
