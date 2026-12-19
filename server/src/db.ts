import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import type {
  ActivityState,
  GroupMember,
  HeadingIntent,
  LiftWaitSample,
  MeetupPin,
  OpsStatus,
  RunLog,
  ShareSession,
  TrackPoint,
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

function resolveSchemaSql(): string {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(dir, 'schema.sql'),
    path.join(dir, '..', 'src', 'schema.sql'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf8');
    }
  }
  throw new Error('Could not locate server/src/schema.sql');
}

export class AlpineDb {
  readonly sqlite: DatabaseSync;
  readonly dbPath: string;

  constructor(dbPath?: string) {
    this.dbPath =
      dbPath ??
      process.env.ALPINESYNC_DB_PATH ??
      path.resolve(process.cwd(), 'data', 'alpinesync.db');

    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }

    this.sqlite = new DatabaseSync(this.dbPath);
    const schema = resolveSchemaSql();
    this.sqlite.exec(schema);
  }

  ensureGroup(code: string, resortId: string, name?: string): GroupRecord {
    const existing = this.getGroup(code);
    if (existing) {
      return existing;
    }
    const createdAtMs = Date.now();
    const groupName = name ?? `Group ${code}`;
    this.sqlite
      .prepare(
        `INSERT INTO groups (code, resort_id, name, created_at_ms) VALUES (?, ?, ?, ?)`,
      )
      .run(code, resortId, groupName, createdAtMs);
    return { code, resortId, name: groupName, createdAtMs };
  }

  getGroup(code: string): GroupRecord | null {
    const row = this.sqlite
      .prepare(
        `SELECT code, resort_id, name, created_at_ms FROM groups WHERE code = ?`,
      )
      .get(code) as
      | { code: string; resort_id: string; name: string; created_at_ms: number }
      | undefined;

    if (!row) return null;
    return {
      code: row.code,
      resortId: row.resort_id,
      name: row.name,
      createdAtMs: row.created_at_ms,
    };
  }

  upsertGroupMember(groupCode: string, member: GroupMember): void {
    this.ensureGroup(groupCode, member.resortId);
    this.sqlite
      .prepare(
        `INSERT INTO group_members (
          id, group_code, name, initials, color, resort_id,
          lng, lat, elevation_m, nearest_node_id, run_or_lift_label,
          battery_pct, sharing_active, updated_at_ms, heading_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          group_code = excluded.group_code,
          name = excluded.name,
          initials = excluded.initials,
          color = excluded.color,
          resort_id = excluded.resort_id,
          lng = excluded.lng,
          lat = excluded.lat,
          elevation_m = excluded.elevation_m,
          nearest_node_id = excluded.nearest_node_id,
          run_or_lift_label = excluded.run_or_lift_label,
          battery_pct = excluded.battery_pct,
          sharing_active = excluded.sharing_active,
          updated_at_ms = excluded.updated_at_ms,
          heading_json = excluded.heading_json`,
      )
      .run(
        member.id,
        groupCode,
        member.name,
        member.initials,
        member.color,
        member.resortId,
        member.lng,
        member.lat,
        member.elevationM,
        member.nearestNodeId,
        member.runOrLiftLabel,
        member.batteryPct,
        member.sharingActive ? 1 : 0,
        member.updatedAtMs,
        JSON.stringify(member.heading),
      );
  }

  getGroupMembers(groupCode: string): GroupMember[] {
    const rows = this.sqlite
      .prepare(
        `SELECT id, name, initials, color, resort_id, lng, lat, elevation_m,
                nearest_node_id, run_or_lift_label, battery_pct, sharing_active,
                updated_at_ms, heading_json
         FROM group_members
         WHERE group_code = ?
         ORDER BY name ASC`,
      )
      .all(groupCode) as Array<{
      id: string;
      name: string;
      initials: string;
      color: string;
      resort_id: string;
      lng: number;
      lat: number;
      elevation_m: number;
      nearest_node_id: string;
      run_or_lift_label: string;
      battery_pct: number;
      sharing_active: number;
      updated_at_ms: number;
      heading_json: string;
    }>;

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      initials: row.initials,
      color: row.color,
      resortId: row.resort_id,
      lng: row.lng,
      lat: row.lat,
      elevationM: row.elevation_m,
      nearestNodeId: row.nearest_node_id,
      runOrLiftLabel: row.run_or_lift_label,
      batteryPct: row.battery_pct,
      sharingActive: Boolean(row.sharing_active),
      updatedAtMs: row.updated_at_ms,
      heading: JSON.parse(row.heading_json) as HeadingIntent,
    }));
  }

  getGroupMember(groupCode: string, memberId: string): GroupMember | null {
    const members = this.getGroupMembers(groupCode);
    return members.find((m) => m.id === memberId) ?? null;
  }

  insertTelemetryPacket(packet: TelemetryPacketInput): void {
    this.sqlite
      .prepare(
        `INSERT INTO telemetry_packets (
          group_code, member_id, lng, lat, elevation_m, speed_kmh, bearing_deg, recorded_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        packet.groupCode,
        packet.memberId,
        packet.lng,
        packet.lat,
        packet.elevationM,
        packet.speedKmh,
        packet.bearingDeg,
        packet.recordedAtMs ?? Date.now(),
      );
  }

  insertMeetupPin(pin: MeetupPin): void {
    this.ensureGroup(pin.groupCode, pin.resortId);
    this.sqlite
      .prepare(
        `INSERT INTO meetup_pins (
          id, group_code, resort_id, node_id, label, note, created_by, lng, lat, elevation_m, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          node_id = excluded.node_id,
          label = excluded.label,
          note = excluded.note,
          lng = excluded.lng,
          lat = excluded.lat,
          elevation_m = excluded.elevation_m,
          created_at_ms = excluded.created_at_ms`,
      )
      .run(
        pin.id,
        pin.groupCode,
        pin.resortId,
        pin.nodeId,
        pin.label,
        pin.note ?? null,
        pin.createdBy,
        pin.lng,
        pin.lat,
        pin.elevationM,
        pin.createdAtMs,
      );
  }

  getMeetupPins(groupCode: string): MeetupPin[] {
    const rows = this.sqlite
      .prepare(
        `SELECT id, group_code, resort_id, node_id, label, note, created_by, lng, lat, elevation_m, created_at_ms
         FROM meetup_pins
         WHERE group_code = ?
         ORDER BY created_at_ms DESC`,
      )
      .all(groupCode) as Array<{
      id: string;
      group_code: string;
      resort_id: string;
      node_id: string;
      label: string;
      note: string | null;
      created_by: string;
      lng: number;
      lat: number;
      elevation_m: number;
      created_at_ms: number;
    }>;

    return rows.map((row) => ({
      id: row.id,
      groupCode: row.group_code,
      resortId: row.resort_id,
      nodeId: row.node_id,
      label: row.label,
      ...(row.note ? { note: row.note } : {}),
      createdBy: row.created_by,
      lng: row.lng,
      lat: row.lat,
      elevationM: row.elevation_m,
      createdAtMs: row.created_at_ms,
    }));
  }

  createShareSession(session: ShareSession): void {
    this.ensureGroup(session.groupCode, session.resortId);
    this.sqlite
      .prepare(
        `INSERT INTO share_sessions (
          token, group_code, resort_id, created_by, expires_at_ms, url_path, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        session.token,
        session.groupCode,
        session.resortId,
        session.createdBy,
        session.expiresAtMs,
        session.urlPath,
        Date.now(),
      );
  }

  getShareSession(token: string): ShareSession | null {
    const row = this.sqlite
      .prepare(
        `SELECT token, group_code, resort_id, created_by, expires_at_ms, url_path
         FROM share_sessions
         WHERE token = ?`,
      )
      .get(token) as
      | {
          token: string;
          group_code: string;
          resort_id: string;
          created_by: string;
          expires_at_ms: number;
          url_path: string;
        }
      | undefined;

    if (!row) return null;
    return {
      token: row.token,
      groupCode: row.group_code,
      resortId: row.resort_id,
      createdBy: row.created_by,
      expiresAtMs: row.expires_at_ms,
      urlPath: row.url_path,
    };
  }

  setOpsOverride(resortId: string, edgeId: string, status: OpsStatus): void {
    this.sqlite
      .prepare(
        `INSERT INTO lift_ops_overrides (resort_id, edge_id, status, updated_at_ms)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(resort_id, edge_id) DO UPDATE SET
           status = excluded.status,
           updated_at_ms = excluded.updated_at_ms`,
      )
      .run(resortId, edgeId, status, Date.now());
  }

  getOpsOverrides(resortId: string): Record<string, OpsStatus> {
    const rows = this.sqlite
      .prepare(
        `SELECT edge_id, status FROM lift_ops_overrides WHERE resort_id = ?`,
      )
      .all(resortId) as Array<{ edge_id: string; status: OpsStatus }>;

    const result: Record<string, OpsStatus> = {};
    for (const row of rows) {
      result[row.edge_id] = row.status;
    }
    return result;
  }

  insertWaitSample(resortId: string, sample: LiftWaitSample): void {
    this.sqlite
      .prepare(
        `INSERT INTO lift_wait_samples (resort_id, lift_id, dwell_sec, recorded_at_ms)
         VALUES (?, ?, ?, ?)`,
      )
      .run(resortId, sample.liftId, sample.dwellSec, sample.recordedAtMs);
  }

  getWaitSamples(resortId: string, sinceMs = 0): LiftWaitSample[] {
    const rows = this.sqlite
      .prepare(
        `SELECT lift_id, dwell_sec, recorded_at_ms
         FROM lift_wait_samples
         WHERE resort_id = ? AND recorded_at_ms >= ?
         ORDER BY recorded_at_ms DESC`,
      )
      .all(resortId, sinceMs) as Array<{
      lift_id: string;
      dwell_sec: number;
      recorded_at_ms: number;
    }>;

    return rows.map((row) => ({
      liftId: row.lift_id,
      dwellSec: row.dwell_sec,
      recordedAtMs: row.recorded_at_ms,
    }));
  }

  insertRunLog(run: RunLog): void {
    this.sqlite.exec('BEGIN');
    try {
      this.sqlite
        .prepare(
          `INSERT INTO run_logs (
            id, resort_id, started_at_ms, ended_at_ms, vertical_m, distance_m,
            top_speed_kmh, runs_count, lifts_count
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            resort_id = excluded.resort_id,
            started_at_ms = excluded.started_at_ms,
            ended_at_ms = excluded.ended_at_ms,
            vertical_m = excluded.vertical_m,
            distance_m = excluded.distance_m,
            top_speed_kmh = excluded.top_speed_kmh,
            runs_count = excluded.runs_count,
            lifts_count = excluded.lifts_count`,
        )
        .run(
          run.id,
          run.resortId,
          run.startedAtMs,
          run.endedAtMs,
          run.verticalM,
          run.distanceM,
          run.topSpeedKmh,
          run.runsCount,
          run.liftsCount,
        );

      this.sqlite
        .prepare(`DELETE FROM run_track_points WHERE run_id = ?`)
        .run(run.id);

      const insertPt = this.sqlite.prepare(
        `INSERT INTO run_track_points (
          run_id, seq, lng, lat, elevation_m, speed_kmh, bearing_deg, state, timestamp_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      run.track.forEach((pt, idx) => {
        insertPt.run(
          run.id,
          idx,
          pt.lng,
          pt.lat,
          pt.elevationM,
          pt.speedKmh,
          pt.bearingDeg,
          pt.state,
          pt.timestampMs,
        );
      });
      this.sqlite.exec('COMMIT');
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }
  }

  listRunLogs(resortId?: string): RunLog[] {
    const rows = (
      resortId
        ? this.sqlite
            .prepare(
              `SELECT id, resort_id, started_at_ms, ended_at_ms, vertical_m, distance_m,
                      top_speed_kmh, runs_count, lifts_count
               FROM run_logs
               WHERE resort_id = ?
               ORDER BY started_at_ms DESC`,
            )
            .all(resortId)
        : this.sqlite
            .prepare(
              `SELECT id, resort_id, started_at_ms, ended_at_ms, vertical_m, distance_m,
                      top_speed_kmh, runs_count, lifts_count
               FROM run_logs
               ORDER BY started_at_ms DESC`,
            )
            .all()
    ) as Array<{
      id: string;
      resort_id: string;
      started_at_ms: number;
      ended_at_ms: number;
      vertical_m: number;
      distance_m: number;
      top_speed_kmh: number;
      runs_count: number;
      lifts_count: number;
    }>;

    return rows.map((row) => ({
      id: row.id,
      resortId: row.resort_id,
      startedAtMs: row.started_at_ms,
      endedAtMs: row.ended_at_ms,
      verticalM: row.vertical_m,
      distanceM: row.distance_m,
      topSpeedKmh: row.top_speed_kmh,
      runsCount: row.runs_count,
      liftsCount: row.lifts_count,
      track: this.getTrackPoints(row.id),
    }));
  }

  getRunLog(id: string): RunLog | null {
    const row = this.sqlite
      .prepare(
        `SELECT id, resort_id, started_at_ms, ended_at_ms, vertical_m, distance_m,
                top_speed_kmh, runs_count, lifts_count
         FROM run_logs
         WHERE id = ?`,
      )
      .get(id) as
      | {
          id: string;
          resort_id: string;
          started_at_ms: number;
          ended_at_ms: number;
          vertical_m: number;
          distance_m: number;
          top_speed_kmh: number;
          runs_count: number;
          lifts_count: number;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      resortId: row.resort_id,
      startedAtMs: row.started_at_ms,
      endedAtMs: row.ended_at_ms,
      verticalM: row.vertical_m,
      distanceM: row.distance_m,
      topSpeedKmh: row.top_speed_kmh,
      runsCount: row.runs_count,
      liftsCount: row.lifts_count,
      track: this.getTrackPoints(row.id),
    };
  }

  deleteRunLog(id: string): boolean {
    const result = this.sqlite
      .prepare(`DELETE FROM run_logs WHERE id = ?`)
      .run(id);
    return Number(result.changes) > 0;
  }

  private getTrackPoints(runId: string): TrackPoint[] {
    const rows = this.sqlite
      .prepare(
        `SELECT lng, lat, elevation_m, speed_kmh, bearing_deg, state, timestamp_ms
         FROM run_track_points
         WHERE run_id = ?
         ORDER BY seq ASC`,
      )
      .all(runId) as Array<{
      lng: number;
      lat: number;
      elevation_m: number;
      speed_kmh: number;
      bearing_deg: number;
      state: ActivityState;
      timestamp_ms: number;
    }>;

    return rows.map((row) => ({
      lng: row.lng,
      lat: row.lat,
      elevationM: row.elevation_m,
      speedKmh: row.speed_kmh,
      bearingDeg: row.bearing_deg,
      state: row.state,
      timestampMs: row.timestamp_ms,
    }));
  }

  close(): void {
    this.sqlite.close();
  }
}

export function createDatabase(dbPath?: string): AlpineDb {
  return new AlpineDb(dbPath);
}
