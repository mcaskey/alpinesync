import crypto from 'node:crypto';
import { Router } from 'express';
import { createDemoMembersForResort, type MeetupPin } from '@alpinesync/core';
import type { AlpineStore } from '../db.js';
import {
  DEFAULT_GROUP_CODE,
  DEFAULT_RESORT_ID,
  MountainSimulator,
} from '../simulator.js';
import {
  applyMemberTelemetry,
  buildGroupSnapshot,
  normalizeGroupCode,
  safeGetResortGraph,
  upsertOptInMember,
} from '../snapshot.js';
import type { AlpineWsHub } from '../ws.js';

function parseClockOverride(query: Record<string, unknown>): number | undefined {
  const raw = query.clockMin ?? query.overrideMinutesOfDay;
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const trimmed = raw.trim();
  if (/^\d{1,2}:\d{2}$/.test(trimmed)) {
    const [h, m] = trimmed.split(':').map(Number);
    if (
      Number.isFinite(h) &&
      Number.isFinite(m) &&
      h >= 0 &&
      h < 24 &&
      m >= 0 &&
      m < 60
    ) {
      return h * 60 + m;
    }
  }
  const parsed = Number(trimmed);
  if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 24 * 60) {
    return parsed;
  }
  return undefined;
}

function seedGroupMembersIfEmpty(
  db: AlpineStore,
  groupCode: string,
  resortId: string,
): void {
  if (db.getGroupMembers(groupCode).length > 0) return;
  if (groupCode === DEFAULT_GROUP_CODE && resortId === DEFAULT_RESORT_ID) {
    new MountainSimulator(db).seedDefaultGroup();
    return;
  }
  try {
    const demoMembers = createDemoMembersForResort(resortId);
    for (const demo of demoMembers) {
      db.upsertGroupMember(groupCode, demo);
    }
  } catch {
    // Ignore demo seeding failure
  }
}

export function createGroupsRouter(
  db: AlpineStore,
  wsHub?: AlpineWsHub,
): Router {
  const router = Router();

  router.post('/groups', (req, res) => {
    const body = (req.body ?? {}) as {
      groupCode?: string;
      resortId?: string;
      memberName?: string;
      memberId?: string;
      sharingActive?: boolean;
      lng?: number;
      lat?: number;
      elevationM?: number;
    };

    const groupCode = normalizeGroupCode(body.groupCode);
    if (!groupCode) {
      res.status(400).json({ error: 'Valid groupCode is required' });
      return;
    }

    const existingGroup = db.getGroup(groupCode);
    const resortId =
      typeof body.resortId === 'string' && body.resortId.trim()
        ? body.resortId.trim()
        : existingGroup?.resortId ?? DEFAULT_RESORT_ID;

    const graph = safeGetResortGraph(resortId);
    if (!graph) {
      res.status(400).json({ error: `Unknown resortId: ${resortId}` });
      return;
    }

    db.setGroupResort(groupCode, resortId);
    seedGroupMembersIfEmpty(db, groupCode, resortId);

    if (typeof body.memberName === 'string' && body.memberName.trim()) {
      const { member } = upsertOptInMember(db, {
        groupCode,
        memberId: body.memberId,
        memberName: body.memberName,
        resortId,
        sharingActive: Boolean(body.sharingActive),
        lng: body.lng,
        lat: body.lat,
        elevationM: body.elevationM,
      });
      wsHub?.broadcastMemberUpdate(groupCode, member);
    }

    const snapshot = buildGroupSnapshot(db, groupCode, resortId);
    res.status(200).json(snapshot);
  });

  router.get('/groups/:code', (req, res) => {
    const groupCode = normalizeGroupCode(req.params.code) || req.params.code;
    const resortId =
      typeof req.query.resortId === 'string' ? req.query.resortId : undefined;
    const clockMin = parseClockOverride(req.query as Record<string, unknown>);
    const snapshot = buildGroupSnapshot(db, groupCode, resortId, clockMin);
    res.json(snapshot);
  });

  router.get('/groups/:code/poll', (req, res) => {
    const groupCode = normalizeGroupCode(req.params.code) || req.params.code;
    const resortId =
      typeof req.query.resortId === 'string' ? req.query.resortId : undefined;
    const clockMin = parseClockOverride(req.query as Record<string, unknown>);
    const snapshot = buildGroupSnapshot(db, groupCode, resortId, clockMin);
    res.json(snapshot);
  });

  router.post('/groups/:code/opt-in', (req, res) => {
    const groupCode = normalizeGroupCode(req.params.code);
    if (!groupCode) {
      res.status(400).json({ error: 'Valid group code is required' });
      return;
    }

    const body = (req.body ?? {}) as {
      memberId?: string;
      memberName?: string;
      resortId?: string;
      sharingActive?: boolean;
      lng?: number;
      lat?: number;
      elevationM?: number;
    };

    if (typeof body.sharingActive !== 'boolean') {
      res.status(400).json({ error: 'sharingActive boolean is required' });
      return;
    }

    if (
      typeof body.resortId === 'string' &&
      body.resortId.trim() &&
      !safeGetResortGraph(body.resortId.trim())
    ) {
      res.status(400).json({ error: `Unknown resortId: ${body.resortId}` });
      return;
    }

    const existingGroup = db.getGroup(groupCode);
    const resolvedResortId =
      typeof body.resortId === 'string' && body.resortId.trim()
        ? body.resortId.trim()
        : existingGroup?.resortId ?? DEFAULT_RESORT_ID;

    db.ensureGroup(groupCode, resolvedResortId);
    seedGroupMembersIfEmpty(db, groupCode, resolvedResortId);

    const { member, sessionExpiresAtMs } = upsertOptInMember(db, {
      groupCode,
      memberId: body.memberId,
      memberName: body.memberName,
      resortId: resolvedResortId,
      sharingActive: body.sharingActive,
      lng: body.lng,
      lat: body.lat,
      elevationM: body.elevationM,
    });

    wsHub?.broadcastMemberUpdate(groupCode, member);
    res.json({
      ok: true,
      member,
      sessionExpiresAtMs,
    });
  });

  router.post('/groups/:code/telemetry', (req, res) => {
    const body = req.body as
      | {
          memberId?: string;
          lng?: number;
          lat?: number;
          elevationM?: number;
          speedKmh?: number;
          bearingDeg?: number;
          batteryPct?: number;
          resortId?: string;
        }
      | undefined;

    if (
      !body?.memberId ||
      typeof body.lng !== 'number' ||
      typeof body.lat !== 'number' ||
      typeof body.elevationM !== 'number' ||
      typeof body.speedKmh !== 'number' ||
      typeof body.bearingDeg !== 'number'
    ) {
      res.status(400).json({
        error:
          'memberId, lng, lat, elevationM, speedKmh, and bearingDeg are required numbers',
      });
      return;
    }

    const groupCode = normalizeGroupCode(req.params.code) || req.params.code;
    const member = applyMemberTelemetry(db, {
      groupCode,
      memberId: body.memberId,
      lng: body.lng,
      lat: body.lat,
      elevationM: body.elevationM,
      speedKmh: body.speedKmh,
      bearingDeg: body.bearingDeg,
      batteryPct: body.batteryPct,
      resortId: body.resortId,
    });

    if (member.sharingActive) {
      wsHub?.broadcastMemberUpdate(groupCode, member);
    }
    res.json({ ok: true, member });
  });

  router.post('/groups/:code/meetup', (req, res) => {
    const body = req.body as
      | {
          resortId?: string;
          nodeId?: string;
          label?: string;
          note?: string;
          createdBy?: string;
          lng?: number;
          lat?: number;
          elevationM?: number;
        }
      | undefined;

    if (!body?.nodeId) {
      res.status(400).json({ error: 'nodeId is required' });
      return;
    }

    const groupCode = normalizeGroupCode(req.params.code) || req.params.code;
    const group = db.getGroup(groupCode);
    const resortId = body.resortId ?? group?.resortId ?? DEFAULT_RESORT_ID;
    const graph = safeGetResortGraph(resortId);
    const node = graph?.nodes.find((n) => n.id === body.nodeId);

    const lng = body.lng ?? node?.lng;
    const lat = body.lat ?? node?.lat;
    const elevationM = body.elevationM ?? node?.elevationM ?? 2000;

    if (typeof lng !== 'number' || typeof lat !== 'number') {
      res.status(400).json({
        error: 'Valid nodeId in resort or explicit lng/lat coordinates required',
      });
      return;
    }

    const pin: MeetupPin = {
      id: `pin_${crypto.randomBytes(6).toString('hex')}`,
      groupCode,
      resortId,
      nodeId: body.nodeId,
      label: body.label ?? node?.name ?? 'Meetup Point',
      ...(body.note ? { note: body.note } : {}),
      createdBy: body.createdBy ?? 'Self',
      lng,
      lat,
      elevationM,
      createdAtMs: Date.now(),
    };

    db.insertMeetupPin(pin);
    wsHub?.broadcastMeetupPin(groupCode, pin);
    res.status(201).json(pin);
  });

  router.delete('/groups/:code/meetup/:pinId', (req, res) => {
    const groupCode = normalizeGroupCode(req.params.code) || req.params.code;
    const pinId = req.params.pinId;
    const deleted = db.deleteMeetupPin(groupCode, pinId);
    if (!deleted) {
      res.status(404).json({ error: `Meetup pin not found: ${pinId}` });
      return;
    }
    res.json({
      ok: true,
      deleted: true,
      id: pinId,
      groupCode,
    });
  });

  return router;
}
