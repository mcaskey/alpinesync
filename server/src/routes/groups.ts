import crypto from 'node:crypto';
import { Router } from 'express';
import type { MeetupPin } from '@alpinesync/core';
import type { AlpineDb } from '../db.js';
import { DEFAULT_RESORT_ID } from '../simulator.js';
import {
  applyMemberTelemetry,
  buildGroupSnapshot,
  safeGetResortGraph,
} from '../snapshot.js';
import type { AlpineWsHub } from '../ws.js';

export function createGroupsRouter(
  db: AlpineDb,
  wsHub?: AlpineWsHub,
): Router {
  const router = Router();

  router.get('/groups/:code', (req, res) => {
    const resortId =
      typeof req.query.resortId === 'string' ? req.query.resortId : undefined;
    const snapshot = buildGroupSnapshot(db, req.params.code, resortId);
    res.json(snapshot);
  });

  router.get('/groups/:code/poll', (req, res) => {
    const resortId =
      typeof req.query.resortId === 'string' ? req.query.resortId : undefined;
    const snapshot = buildGroupSnapshot(db, req.params.code, resortId);
    res.json(snapshot);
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

    const member = applyMemberTelemetry(db, {
      groupCode: req.params.code,
      memberId: body.memberId,
      lng: body.lng,
      lat: body.lat,
      elevationM: body.elevationM,
      speedKmh: body.speedKmh,
      bearingDeg: body.bearingDeg,
      batteryPct: body.batteryPct,
      resortId: body.resortId,
    });

    wsHub?.broadcastMemberUpdate(req.params.code, member);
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

    const group = db.getGroup(req.params.code);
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
      groupCode: req.params.code,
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
    wsHub?.broadcastMeetupPin(req.params.code, pin);
    res.status(201).json(pin);
  });

  return router;
}
